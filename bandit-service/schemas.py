from pydantic import BaseModel, Field, model_validator
from typing import List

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

    @model_validator(mode="after")
    def unique_variants(self):
        ids = [variant.variant_id for variant in self.variants]
        if len(ids) != len(set(ids)):
            raise ValueError("variant IDs must be unique")
        return self

class VariantWeightInfo(BaseModel):
    variant_id: int
    new_weight: int

class OptimizeResponse(BaseModel):
    experiment_id: int
    updated_weights: List[VariantWeightInfo]
