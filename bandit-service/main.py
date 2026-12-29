from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Header, Depends
from fastapi.responses import JSONResponse
import monitoring
import os
import requests
from schemas import OptimizeRequest, OptimizeResponse, VariantWeightInfo
from thompson import calculate_thompson_weights

@asynccontextmanager
async def lifespan(app):
    monitoring.start()
    yield
    monitoring.flush()


app = FastAPI(title="Bandit Optimization Service", lifespan=lifespan)


@app.exception_handler(Exception)
async def unexpected_error(request, error):
    monitoring.capture(error)
    return JSONResponse(status_code=500, content={"detail": "Optimizer failed"})

# Read config from environment (default to match Node service locally)
API_KEY = os.environ.get("BANDIT_API_KEY", "internal-service-key")
NODE_SERVICE_URL = os.environ.get("NODE_SERVICE_URL", "http://localhost:3000")

def verify_api_key(x_api_key: str = Header(...)):
    if x_api_key != API_KEY:
        raise HTTPException(status_code=403, detail="Invalid API Key")
    return x_api_key

@app.post("/optimize", response_model=OptimizeResponse, dependencies=[Depends(verify_api_key)])
def optimize_experiment(request: OptimizeRequest):
    """
    1. Receives current variant metrics from the Node service
    2. Calculates new weights using Thompson Sampling
    3. Calls the Node service back to apply the new weights
    """
    new_weights_dict = calculate_thompson_weights(request.variants, request.min_weight)
    
    # Format the updated weights for the response
    updated_weights = [
        VariantWeightInfo(variant_id=vid, new_weight=weight)
        for vid, weight in new_weights_dict.items()
    ]
    
    # Call the Node.js service to actually update the weights in the database
    # Since this is service-to-service, we authenticate using our shared API key
    try:
        response = requests.patch(
            f"{NODE_SERVICE_URL}/internal/experiments/{request.experiment_id}/weights",
            json={"weights": new_weights_dict, "run_id": str(request.run_id)},
            headers={"X-API-Key": API_KEY},
            timeout=10
        )
        response.raise_for_status()
    except requests.exceptions.HTTPError as e:
        status = e.response.status_code if e.response is not None else 500
        if status >= 500:
            monitoring.capture(e)
        raise HTTPException(status_code=status, detail="Weight update rejected") from e
    except requests.exceptions.RequestException as e:
        monitoring.capture(e)
        raise HTTPException(status_code=502, detail="Weight update unavailable") from e
        
    return OptimizeResponse(
        experiment_id=request.experiment_id,
        updated_weights=updated_weights
    )

@app.get("/health")
def health_check():
    return {"status": "ok"}
