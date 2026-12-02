import { expect, test } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

type Routine = {
  id: string; name: string; description: string; revision: number;
  entries: Array<{ id: string; position: number; exercise_id: string; exercise_name: string; planned_sets: number; planned_reps: number }>;
};
type SetRecord = { id: string; position: number; reps: number; load_grams: number; volume_gram_reps: number };
type Session = {
  id: string; routine_id: string; routine_name: string; routine_revision: number; performed_on: string;
  entry_count: number; set_count: number; total_reps: number; volume_gram_reps: number;
  entries: Array<{ id: string; routine_entry_id: string; position: number; exercise_id: string; exercise_name: string; planned_sets: number; planned_reps: number; set_count: number; total_reps: number; volume_gram_reps: number; sets: SetRecord[] }>;
};
type Summary = { session_count: number; set_count: number; total_reps: number; bodyweight_reps: number; volume_gram_reps: number };
type Progress = {
  session_count: number; set_count: number; total_reps: number; volume_gram_reps: number;
  points: Array<{ session_id: string; performed_on: string; set_count: number; total_reps: number; volume_gram_reps: number; max_load_grams: number }>;
};
const mutationHeaders = { Origin: 'http://127.0.0.1:8034', 'X-Requested-With': 'Project100' };
const seedRange = 'start=2026-11-01&end=2026-12-01';

async function get<T>(request: APIRequestContext, path: string): Promise<T> {
  const response = await request.get(path);
  expect(response.ok()).toBe(true);
  return await response.json() as T;
}

async function openWorkspace(page: Page) {
  await page.goto('/');
  await expect(page.getByLabel('Progress exercise', { exact: true })).toHaveValue('squat');
  await expect(page.getByRole('table', { name: 'Workout history for selected filters' })).toBeVisible();
}

// These run before append-only session tests; each capture asserts the pristine seed.
for (const width of [375, 768, 1440]) {
  test(`pristine ${width}px keyboard, accessibility, overflow and actual screenshot`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 1000 });
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await openWorkspace(page);
    const sessions = await get<Array<{ id: string }>>(request, '/api/sessions');
    expect(sessions.map(session => session.id).sort()).toEqual(['s1', 's2', 's3']);
    expect((await get<Routine[]>(request, '/api/routines')).map(routine => routine.id).sort()).toEqual(['r1', 'r2']);
    expect(await get<Summary>(request, `/api/summary?${seedRange}`)).toMatchObject({ session_count: 3, set_count: 24, total_reps: 186, bodyweight_reps: 60, volume_gram_reps: 5_005_500 });
    await expect(page.getByRole('table', { name: 'Workout history for selected filters' }).locator('tbody tr')).toHaveCount(3);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Create routine', exact: true }).click();
    await expect(page.getByRole('dialog').getByLabel('Routine name', { exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations).toEqual([]);
    expect(pageErrors).toEqual([]);
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo(0, 0));
    const folder = resolve('../docs/screenshots');
    await mkdir(folder, { recursive: true });
    await page.screenshot({ path: `${folder}/workouts-${width}.png`, fullPage: true, animations: 'disabled' });
  });
}

test('catalog filters and real progress table agree with exact API quantities', async ({ page, request }) => {
  await openWorkspace(page);
  const catalog = page.getByRole('region', { name: 'Exercise catalog', exact: true });
  await page.getByLabel('Search exercises', { exact: true }).fill('dead');
  await expect(catalog).toContainText('Dead Bug');
  await expect(catalog).not.toContainText('Back Squat');
  await page.getByLabel('Search exercises', { exact: true }).fill('');
  await page.getByLabel('Exercise category', { exact: true }).selectOption('upper');
  await expect(catalog).toContainText('Dumbbell Press');
  await expect(catalog).toContainText('Push-up');
  await expect(catalog).not.toContainText('Back Squat');
  const progress = await get<Progress>(request, `/api/exercises/squat/progress?${seedRange}`);
  expect(progress).toMatchObject({ session_count: 2, set_count: 6, total_reps: 30, volume_gram_reps: 1_837_500 });
  expect(progress.points.map(point => [point.session_id, point.volume_gram_reps, point.max_load_grams])).toEqual([['s1', 900_000, 60_000], ['s3', 937_500, 62_500]]);
  await page.getByText('View exercise progress table', { exact: true }).click();
  const table = page.getByRole('table', { name: 'Exercise progress for selected filters' });
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table).toContainText('900 kg·reps');
  await expect(table).toContainText('937.5 kg·reps');
  await expect(table).toContainText('60 kg');
  await expect(table).toContainText('62.5 kg');
  expect(await table.locator('tbody tr').evaluateAll(rows => rows.map(row => Array.from(row.querySelectorAll('th,td'), cell => cell.textContent)))).toEqual([
    ['Nov 20, 2026', '3', '15', '60 kg', '900 kg·reps'],
    ['Nov 28, 2026', '3', '15', '62.5 kg', '937.5 kg·reps'],
  ]);
  await page.getByRole('button', { name: 'Nov 28: 937.5 kg·reps', exact: true }).click();
  await expect(page.locator('.chart-detail')).toHaveText('Nov 28, 2026 · 15 reps · 62.5 kg maximum load · 937.5 kg·reps');
  await page.getByRole('button', { name: 'View progress for Push-up', exact: true }).click();
  await expect(page.getByLabel('Progress exercise', { exact: true })).toHaveValue('pushup');
  await expect(page.getByRole('heading', { name: 'Exercise progress', exact: true })).toBeFocused();
  const bodyweight = await get<Progress>(request, `/api/exercises/pushup/progress?${seedRange}`);
  expect(bodyweight).toMatchObject({ session_count: 2, set_count: 4, total_reps: 44, volume_gram_reps: 0 });
  expect(bodyweight.points.every(point => point.max_load_grams === 0 && point.volume_gram_reps === 0)).toBe(true);
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table).toContainText('0 kg·reps');
});

test('half-open dates consistently filter history, summary and chronological progress', async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByLabel('Start date', { exact: true }).fill('2026-11-24');
  await page.getByLabel('End date (exclusive)', { exact: true }).fill('2026-11-28');
  const history = page.getByRole('table', { name: 'Workout history for selected filters' });
  await expect(history.locator('tbody tr')).toHaveCount(1);
  await expect(history).toContainText('Foundation B');
  const range = 'start=2026-11-24&end=2026-11-28';
  expect(await get<Summary>(request, `/api/summary?${range}`)).toMatchObject({ session_count: 1, set_count: 8, total_reps: 64, bodyweight_reps: 16, volume_gram_reps: 2_160_000 });
  const region = page.getByRole('region', { name: 'Training overview', exact: true });
  await expect(region).toContainText('2,160 kg·reps');
  const empty = await get<Progress>(request, `/api/exercises/squat/progress?${range}`);
  expect(empty).toMatchObject({ session_count: 0, set_count: 0, total_reps: 0, volume_gram_reps: 0, points: [] });
  await expect(page.getByRole('region', { name: 'Exercise progress', exact: true })).toContainText('No sessions for this exercise');
  await page.getByLabel('Progress exercise', { exact: true }).selectOption('hinge');
  await page.getByText('View exercise progress table', { exact: true }).click();
  const progressTable = page.getByRole('table', { name: 'Exercise progress for selected filters' });
  await expect(progressTable.locator('tbody tr')).toHaveCount(1);
  await expect(progressTable).toContainText('1,260 kg·reps');
  expect((await get<Progress>(request, `/api/exercises/hinge/progress?${range}`)).points).toEqual([expect.objectContaining({ session_id: 's2', set_count: 3, total_reps: 18, volume_gram_reps: 1_260_000, max_load_grams: 70_000 })]);
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(history.locator('tbody tr')).toHaveCount(3);
});

test('failed real statistics request recovers through Retry', async ({ page }) => {
  await page.route('**/api/summary?**', route => route.abort('failed'));
  await page.goto('/');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.unroute('**/api/summary?**');
  await page.getByRole('button', { name: 'Retry loading', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Workout history for selected filters' }).locator('tbody tr')).toHaveCount(3);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('ordered routine to exact logged sets, persistent history and isolated template edits', async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole('button', { name: 'Create routine', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Routine name', { exact: true }).fill('Browser ordered routine');
  await dialog.getByLabel('Routine description', { exact: true }).fill('Fictional ordered snapshot evidence');
  await dialog.getByRole('button', { name: 'Save routine', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Add at least one exercise');
  for (const exercise of ['press', 'squat', 'pushup', 'squat']) {
    await dialog.getByLabel('Exercise to add', { exact: true }).selectOption(exercise);
    await dialog.getByRole('button', { name: 'Add exercise', exact: true }).click();
  }
  await dialog.getByRole('button', { name: 'Move entry 2 up', exact: true }).click();
  const plannedReps = [5, 8, 10, 2];
  for (let entry = 1; entry <= 4; entry++) {
    await dialog.getByLabel(`Planned sets for entry ${entry}`, { exact: true }).fill('1');
    await dialog.getByLabel(`Planned reps for entry ${entry}`, { exact: true }).fill(String(plannedReps[entry - 1]));
  }
  await dialog.getByRole('button', { name: 'Save routine', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const routine = (await get<Routine[]>(request, '/api/routines')).find(item => item.name === 'Browser ordered routine');
  expect(routine).toBeDefined();
  expect(routine!.entries.map(entry => entry.exercise_id)).toEqual(['squat', 'press', 'pushup', 'squat']);
  expect(routine!.entries.map(entry => entry.position)).toEqual([0, 1, 2, 3]);
  expect(new Set(routine!.entries.map(entry => entry.id)).size).toBe(4);
  await page.reload();
  await page.getByRole('button', { name: 'Log workout from Browser ordered routine', exact: true }).click();
  await dialog.getByLabel('Workout date', { exact: true }).fill('2026-12-02');
  await dialog.getByRole('textbox', { name: 'Workout notes', exact: true }).fill('Exact unit and snapshot browser evidence');
  const bodyweightLoad = dialog.getByLabel('Load (kg) for entry 3 set 1', { exact: true });
  await expect(bodyweightLoad).toBeDisabled();
  await expect(bodyweightLoad).toHaveValue('0');
  await dialog.getByLabel('Load (kg) for entry 1 set 1', { exact: true }).fill('60.1259');
  await dialog.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('at most three decimal places');
  for (const [entry, load] of [[1, '60.125'], [2, '20.2'], [4, '10.1']] as const) {
    await dialog.getByLabel(`Load (kg) for entry ${entry} set 1`, { exact: true }).fill(load);
  }
  await dialog.getByRole('button', { name: 'Add set to entry 1', exact: true }).click();
  await dialog.getByLabel('Reps for entry 1 set 2', { exact: true }).fill('3');
  await dialog.getByLabel('Load (kg) for entry 1 set 2', { exact: true }).fill('0');
  await page.route('**/api/sessions', route => route.request().method() === 'POST' ? route.abort('failed') : route.continue());
  await dialog.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Load (kg) for entry 1 set 1', { exact: true })).toHaveValue('60.125');
  await expect(dialog.getByRole('textbox', { name: 'Workout notes', exact: true })).toHaveValue('Exact unit and snapshot browser evidence');
  await page.unroute('**/api/sessions');
  await dialog.getByRole('button', { name: 'Save workout', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Workout details', exact: true })).toBeVisible();
  const header = (await get<Array<{ id: string; routine_id: string }>>(request, '/api/sessions')).find(session => session.routine_id === routine!.id);
  expect(header).toBeDefined();
  const saved = await get<Session>(request, `/api/sessions/${header!.id}`);
  expect(saved).toMatchObject({ routine_name: 'Browser ordered routine', routine_revision: 1, entry_count: 4, set_count: 5, total_reps: 28, volume_gram_reps: 482_425 });
  expect(saved.entries.map(entry => entry.exercise_id)).toEqual(['squat', 'press', 'pushup', 'squat']);
  expect(saved.entries[0].sets.map(set => [set.position, set.reps, set.load_grams, set.volume_gram_reps])).toEqual([[0, 5, 60_125, 300_625], [1, 3, 0, 0]]);
  expect(saved.entries[2].sets[0]).toMatchObject({ reps: 10, load_grams: 0, volume_gram_reps: 0 });
  await expect(dialog.getByRole('table', { name: 'Logged sets for entry 1: Back Squat', exact: true })).toContainText('60.125 kg');
  await dialog.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.getByRole('button', { name: 'Edit routine Browser ordered routine', exact: true }).click();
  await dialog.getByLabel('Routine name', { exact: true }).fill('Browser revised template');
  await dialog.getByRole('button', { name: 'Move entry 4 up', exact: true }).click();
  await dialog.getByLabel('Planned reps for entry 1', { exact: true }).fill('9');
  await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const edited = await get<Routine>(request, `/api/routines/${routine!.id}`);
  expect(edited.revision).toBe(2);
  expect(edited.entries.map(entry => entry.exercise_id)).toEqual(['squat', 'press', 'squat', 'pushup']);
  expect(edited.entries.every(entry => !routine!.entries.some(old => old.id === entry.id))).toBe(true);
  expect(await get<Session>(request, `/api/sessions/${saved.id}`)).toEqual(saved);
  await page.reload();
  await page.getByLabel('End date (exclusive)', { exact: true }).fill('2026-12-03');
  await page.getByRole('button', { name: `View workout ${saved.id}`, exact: true }).click();
  await expect(dialog).toContainText('Browser ordered routine');
  await expect(dialog).not.toContainText('Browser revised template');
  await expect(dialog.getByRole('table', { name: 'Logged sets for entry 4: Back Squat', exact: true })).toContainText('10.1 kg');
  const repeated = await get<Progress>(request, '/api/exercises/squat/progress?start=2026-12-02&end=2026-12-03');
  expect(repeated).toMatchObject({ session_count: 1, set_count: 3, total_reps: 10, volume_gram_reps: 320_825 });
  expect(repeated.points).toHaveLength(1);
});

test('real API stale revision and invalid bodyweight submissions create no history', async ({ request }) => {
  const routineInput = { name: 'Revision boundary fixture', description: '', entries: [{ exercise_id: 'pushup', planned_sets: 1, planned_reps: 10 }] };
  const creation = await request.post('/api/routines', { headers: mutationHeaders, data: routineInput });
  expect(creation.ok()).toBe(true);
  const original = await creation.json() as Routine;
  const update = await request.put(`/api/routines/${original.id}`, { headers: mutationHeaders, data: { ...routineInput, expected_revision: original.revision } });
  expect(update.ok()).toBe(true);
  const routine = await update.json() as Routine;
  const before = await get<Array<{ id: string }>>(request, '/api/sessions');
  const baseInput = { routine_id: routine.id, expected_routine_revision: routine.revision, performed_on: '2026-12-02', notes: '', entries: routine.entries.map(entry => ({ routine_entry_id: entry.id, sets: [{ reps: 1, load_grams: 0 }] })) };
  const staleSession = await request.post('/api/sessions', { headers: mutationHeaders, data: { ...baseInput, expected_routine_revision: 1 } });
  expect(staleSession.status()).toBe(409);
  const staleEdit = await request.put(`/api/routines/${routine.id}`, { headers: mutationHeaders, data: { name: 'Stale unwanted change', description: '', expected_revision: 1, entries: routine.entries.map(entry => ({ exercise_id: entry.exercise_id, planned_sets: 1, planned_reps: 1 })) } });
  expect(staleEdit.status()).toBe(409);
  const bodyweightEntry = routine.entries.findIndex(entry => entry.exercise_id === 'pushup');
  baseInput.entries[bodyweightEntry].sets[0].load_grams = 1;
  const invalid = await request.post('/api/sessions', { headers: mutationHeaders, data: baseInput });
  expect(invalid.status()).toBe(422);
  expect(await get<Array<{ id: string }>>(request, '/api/sessions')).toEqual(before);
  expect(await get<Routine>(request, `/api/routines/${routine.id}`)).toEqual(routine);
});
