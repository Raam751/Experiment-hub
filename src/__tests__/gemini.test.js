const { enabled, generate, safeText } = require('../services/gemini.service');
const original = process.env;
const draft = {
    name: 'Lesson interface', hypothesis: 'A visual start makes the initial task easier.',
    goal: 'Lesson completed', conversion_definition: 'Server validates the lesson.',
    control: 'Terminal', treatment: 'Board', control_description: 'Use the terminal.',
    treatment_description: 'Select commands on a board.', control_key: 'lesson_terminal', treatment_key: 'lesson_board'
};
const reply = output => ({ status: 'completed', steps: [
    { type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(output) }] }
] });
beforeEach(() => {
    process.env = { ...original, GEMINI_MOCK: 'false', GEMINI_API_KEY: 'synthetic-local-key', GEMINI_WORKSPACE_IDS: '15', GEMINI_ADMIN_EMAIL: '', GEMINI_ACCESS: '', GEMINI_SHARED_DAILY_LIMIT: '' };
    jest.spyOn(global, 'fetch').mockResolvedValue(Response.json(reply(draft)));
});
afterEach(() => { jest.restoreAllMocks(); process.env = original; });

test('provider access requires a configured admin workspace and excludes guests', () => {
    const admin = { role: 'admin', workspace_id: 15 };
    expect(enabled(admin)).toBe(true);
    expect(enabled({ ...admin, role: 'viewer' })).toBe(false);
    expect(enabled({ ...admin, workspace_id: 16 })).toBe(false);
    expect(enabled({ ...admin, expires_at: 'soon' })).toBe(false);
    delete process.env.GEMINI_API_KEY;
    expect(enabled(admin)).toBe(false);
});

test('restricting access to one admin also enforces workspace, role and permanent membership', () => {
    const owner = { email: 'owner@example.test', role: 'admin', workspace_id: 15 };
    process.env.GEMINI_ADMIN_EMAIL = owner.email;
    expect(enabled(owner)).toBe(true);
    expect(enabled({ ...owner, email: 'other@example.test' })).toBe(false);
    expect(enabled({ ...owner, email: undefined })).toBe(false);
    expect(enabled({ ...owner, workspace_id: 16 })).toBe(false);
    expect(enabled({ ...owner, role: 'viewer' })).toBe(false);
    expect(enabled({ ...owner, expires_at: 'soon' })).toBe(false);
});

test('shared mode opens other workspaces, viewers and expiring sessions without enabling anonymous calls', () => {
    process.env.GEMINI_ACCESS = 'shared';
    process.env.GEMINI_ADMIN_EMAIL = 'owner@example.test';
    const member = { role: 'admin', workspace_id: 27 };
    expect(enabled(member)).toBe(true);
    expect(enabled({ ...member, role: 'viewer' })).toBe(true);
    expect(enabled({ ...member, expires_at: 'soon' })).toBe(true);
    expect(enabled(null)).toBe(false);
    expect(enabled({ ...member, role: 'invalid' })).toBe(false);
    process.env.GEMINI_SHARED_DAILY_LIMIT = 'bad';
    expect(enabled(member)).toBe(false);
    delete process.env.GEMINI_SHARED_DAILY_LIMIT;
    delete process.env.GEMINI_API_KEY;
    expect(enabled(member)).toBe(false);
});

test('unsupported and paid-only country hints prevent shared free-tier requests', () => {
    const blocked = require('../configs/geminiRegions');
    for (const country of ['DE', 'GB', 'ch', 'IS', 'NO', 'XX', 'unknown']) expect(blocked(country)).toBe(true);
    for (const country of ['IN', 'us', 'CA', 'JP']) expect(blocked(country)).toBe(false);
});

test('draft uses a stateless structured request with no tools or embedded credentials', async () => {
    const idea = 'Make lessons easier';
    expect(await generate('draft', { idea })).toEqual(draft);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(options.headers['x-goog-api-key']).toBe(process.env.GEMINI_API_KEY);
    expect(options.body).not.toContain(process.env.GEMINI_API_KEY);
    const body = JSON.parse(options.body);
    expect(body.store).toBe(false);
    expect(body.tools).toBeUndefined();
    expect(JSON.parse(body.input)).toEqual({ idea });
    expect(body.response_format.schema.required.sort()).toEqual(Object.keys(draft).sort());
});

test.each([{ status: 'running' }, { mode: 'adaptive' }, { control: draft.treatment },
    { control_key: draft.treatment_key }, { treatment_key: 'bad value!' }, { goal: ' ' },
    { hypothesis: 'x'.repeat(501) }, { name: 'synthetic-local-key' }])('rejects invalid generated field %o', async changes => {
    fetch.mockResolvedValue(Response.json(reply({ ...draft, ...changes })));
    await expect(generate('history', {})).rejects.toThrow();
});

test.each(['The treatment won.', 'Would you ship the winner?', 'What if lift is 70%?',
    'Is this statistically significant?', 'What about https://example.com?'])('rejects unsafe interpretation %s', async follow_up => {
    fetch.mockResolvedValue(Response.json(reply({ explanation: 'Prior experience could matter.', follow_up })));
    await expect(generate('insights', {})).rejects.toThrow();
});

test('rejects timeouts, throttling, refusals and malformed JSON without retrying', async () => {
    fetch.mockRejectedValueOnce(new Error('timeout'))
        .mockResolvedValueOnce(new Response(null, { status: 429 }))
        .mockResolvedValueOnce(Response.json({ status: 'failed' }))
        .mockResolvedValueOnce(new Response('invalid'));
    for (let i = 0; i < 4; i++) await expect(generate('draft', {})).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(4);
});

test('local mock responses never dispatch to Gemini even with a key', async () => {
    process.env.GEMINI_MOCK = 'true';
    const review = await generate('review', {});
    expect(review.design).toMatch(/treatment/);
    await expect(generate('draft', {})).resolves.toHaveProperty('control_key', 'lesson_terminal');
    expect(fetch).not.toHaveBeenCalled();
});

test('blocks workspace keys and emails in free text before sharing', () => {
    expect(safeText('eh_' + 'x'.repeat(43))).toBe(false);
    expect(safeText('employee@example.test')).toBe(false);
    expect(safeText('Test different checkout forms')).toBe(true);
});

test('rejects an asserted explanation even with a legitimate follow-up', async () => {
    fetch.mockResolvedValue(Response.json(reply({ explanation: 'The experience increased completion.', follow_up: 'Would hints help?' })));
    await expect(generate('insights', {})).rejects.toThrow();
});

test('turns generated identifiers into readable display labels while preserving mapping keys', async () => {
    const example = {
        ...draft, name: 'vocabulary_interface_comparison', goal: 'complete_first_practice_session',
        control: 'static_vocabulary_list', treatment: 'interactive_flashcards',
        control_key: 'control_vocabulary_list', treatment_key: 'treatment_interactive_flashcards'
    };
    fetch.mockResolvedValue(Response.json(reply(example)));
    expect(await generate('draft', {})).toEqual({
        ...example, name: 'Vocabulary interface comparison', goal: 'Complete first practice session',
        control: 'Static vocabulary list', treatment: 'Interactive flashcards'
    });
    fetch.mockResolvedValue(Response.json(reply({ ...example, treatment: 'Static vocabulary list' })));
    await expect(generate('draft', {})).rejects.toThrow();
});
