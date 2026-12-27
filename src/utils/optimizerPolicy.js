const intervals = [0, 15, 60, 360, 1440];

function invalid(message, status = 400) {
    return Object.assign(new Error(message), { status });
}

function checkInterval(minutes) {
    if (!intervals.includes(minutes)) throw invalid('Choose manual, 15 minutes, hourly, 6 hours or daily');
}

function policy(options, guest) {
    const { min_exposures = 100, min_weight = 5, optimizer_interval_minutes = guest ? 0 : 60 } = options;
    if (!Number.isInteger(min_exposures) || min_exposures < 20 || min_exposures > 1000000)
        throw invalid('Minimum exposures per variant must be an integer between 20 and 1,000,000');
    if (!Number.isInteger(min_weight) || min_weight < 1 || min_weight > 49)
        throw invalid('Minimum traffic per variant must be a whole percentage between 1 and 49');
    checkInterval(optimizer_interval_minutes);
    if (guest && optimizer_interval_minutes) throw invalid('Demo optimization is manual only');
    return { min_exposures, min_weight, optimizer_interval_minutes };
}

function checkFloor(count, floor) {
    if (count * floor > 100) throw invalid('Too many variants for the minimum traffic share');
}

module.exports = { invalid, policy, checkInterval, checkFloor };
