import pytest
from uuid import uuid4
from pydantic import ValidationError
from schemas import VariantMetrics, OptimizeRequest

@pytest.mark.parametrize("exposures, conversions", [(-1, 0), (10, -1), (10, 11), (1.5, 1), (10, "2")])
def test_invalid_counts_rejected(exposures, conversions):
    with pytest.raises(ValidationError):
        VariantMetrics(variant_id=1, exposures=exposures, conversions=conversions)

def test_duplicate_variant_ids_rejected():
    variant = VariantMetrics(variant_id=1, exposures=100, conversions=2)
    with pytest.raises(ValidationError):
        OptimizeRequest(experiment_id=1, variants=[variant, variant], run_id=uuid4(), min_exposures=100, min_weight=5)

def test_zero_and_all_conversion_boundaries():
    assert VariantMetrics(variant_id=1, exposures=0, conversions=0).conversions == 0
    assert VariantMetrics(variant_id=2, exposures=10, conversions=10).conversions == 10


@pytest.mark.parametrize("n, floor", [(99, 5), (0, 5), (100, 0), (100, 34), (100, 1.5)])
def test_unready_or_impossible_allocations(n, floor):
    variants = [VariantMetrics(variant_id=i, exposures=m, conversions=0)
                for i, m in enumerate([100, n, 300])]
    with pytest.raises(ValidationError):
        OptimizeRequest(experiment_id=1, variants=variants, run_id=uuid4(),
                        min_exposures=100, min_weight=floor)
