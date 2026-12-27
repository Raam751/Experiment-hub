export const intervals = [
  [0, 'Manual only'], [15, 'Every 15 minutes'], [60, 'Hourly'], [360, 'Every 6 hours'], [1440, 'Daily']
];

export function optimizerProgress(experiment, variants, metrics) {
  const rows = variants.map(v => {
    const metric = metrics.find(m => m.variant_id === v.id);
    return { ...v, exposures: Number(metric?.exposures || 0), conversions: Number(metric?.conversions || 0) };
  });
  const ready = rows.length >= 2 && rows.every(row => row.exposures >= experiment.min_exposures);
  const fresh = rows.reduce((sum, row) => sum + row.exposures + row.conversions, 0) > Number(experiment.last_optimizer_events || 0);
  return { rows, ready, fresh };
}
