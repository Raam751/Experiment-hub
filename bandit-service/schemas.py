from pydantic import BaseModel, Field, model_validator
from typing import List
from uuid import UUID

class VariantMetrics(BaseModel):
    variant_id: int
    exposures: int = Field(ge=0, strict=True)
    conversions: int = Field(ge=0, strict=True)

    @model_validator(mode="after")
    def valid_conversions(self):
        if self.conversions > self.exposures:
            raise ValueError("conversions cannot exceed exposures")
        return self

class OptimizeRequest(BaseModel):
    experiment_id: int
    variants: List[VariantMetrics]
    run_id: UUID
    min_exposures: int = Field(ge=20, le=1_000_000, strict=True)
    min_weight: int = Field(ge=1, le=49, strict=True)

    @model_validator(mode="after")
    def validate_allocation(self):
        ids = [variant.variant_id for variant in self.variants]
        if len(ids) != len(set(ids)):
            raise ValueError("variant IDs must be unique")
        if len(ids) < 2 or len(ids) * self.min_weight > 100:
            raise ValueError("invalid variant count for traffic floor")
        if any(v.exposures < self.min_exposures for v in self.variants):
            raise ValueError("every variant must reach the exposure threshold")
        return self

class VariantWeightInfo(BaseModel):
    variant_id: int
    new_weight: int

class OptimizeResponse(BaseModel):
    experiment_id: int
    updated_weights: List[VariantWeightInfo]
