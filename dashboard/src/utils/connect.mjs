import { sdkFile } from './sdk.mjs';

export const installCommand = 'npm install https://raw.githubusercontent.com/Raam751/Experiment-hub/main/dashboard/public/' + sdkFile;
export const mappingKey = variant => variant.implementation_key || 'variant_' + variant.id;

export function trackingCounts(metrics) {
  return metrics.reduce((total, row) => ({
    exposures: total.exposures + Number(row.exposures),
    conversions: total.conversions + Number(row.conversions)
  }), { exposures: 0, conversions: 0 });
}

// Only include implementation metadata. A handoff can be shared outside the dashboard.
export function developerBrief(experiment, variants, baseUrl, guest) {
  return [
    'ExperimentHub · ' + experiment.name + ' (#' + experiment.id + ')',
    guest ? 'Demo only. Create a permanent workspace and replace these example IDs before integrating.' : 'Status: ' + experiment.status,
    'Allocation: ' + (experiment.mode === 'adaptive' ? 'Adaptive (weights can change)' : 'Fixed'),
    ...variants.map(v => [
      (v.is_control ? 'Control' : 'Treatment') + ' #' + v.id + ' · ' + v.name + ' (' + v.weight + '%)',
      mappingKey(v), v.description
    ].filter(Boolean).join(' — ')),
    '',
    'Conversion: ' + experiment.goal,
    experiment.conversion_definition || 'Confirm the exact success condition before tracking conversions.',
    '',
    installCommand,
    'EXPERIMENT_API_URL=' + baseUrl,
    'Set EXPERIMENT_RUNTIME_KEY on your server only. Get a workspace key in Connect.',
    '1. Assign a stable visitor ID and render the experience for the returned mapping key.',
    '2. Record exposure after display. Keep the original assignment.',
    '3. Record conversion on confirmed success using the same assignment.',
    'Guide: https://github.com/Raam751/Experiment-hub/tree/main/sdk/javascript'
  ].join('\n');
}
