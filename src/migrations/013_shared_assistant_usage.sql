-- The provider budget must survive workspace deletion and guest cleanup.
CREATE TABLE shared_assistant_usage (
    singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
    usage_day DATE NOT NULL,
    requests INTEGER NOT NULL CHECK (requests >= 0)
);
