// Example responses for UI development. These never call a provider.
module.exports = function mockSuggestion(task, data) {
    if (task === 'review') return {
        design: 'Does the treatment change anything else that might influence the outcome?',
        measurement: 'What confirms completion if a visitor retries the action?'
    };
    if (task === 'insights') return {
        explanation: 'Differences in exposure tracking could explain the observed pattern.',
        follow_up: 'Would the pattern repeat with a fixed allocation and a new audience?'
    };
    if (task === 'history') {
        const { goal, variants } = data.past_live_tests[0];
        const baseline = variants.find(v => v.control) || variants[0];
        return {
            name: 'Guidance at the point of action', goal: goal.slice(0, 100),
            hypothesis: 'A short explanation at the point of action may reduce uncertainty and improve completion.',
            conversion_definition: 'Use the same confirmed outcome as the previous test. Exclude incomplete attempts.',
            control: baseline.name.slice(0, 100), treatment: 'With inline guidance',
            control_description: 'Keep the previous baseline unchanged.',
            treatment_description: 'Add one short explanation beside the primary action.',
            control_key: 'baseline', treatment_key: 'inline_guidance'
        };
    }
    return {
        name: 'First lesson interface', hypothesis: 'A command board may improve lesson completion because it reduces typing errors.',
        goal: 'First lesson completed', conversion_definition: 'Record once the lesson engine validates the first lesson. Exclude lesson starts.',
        control: 'Terminal', control_description: 'Start with a command prompt.', control_key: 'lesson_terminal',
        treatment: 'Command board', treatment_description: 'Use clickable commands. Keep lesson content unchanged.', treatment_key: 'lesson_board'
    };
};
