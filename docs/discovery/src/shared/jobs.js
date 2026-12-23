/** A transfer as a person sees it: file by file, with a break of the link and a retry. */
import { run } from './app.js';
import { h, icon } from './dom.js';
import { badge, progress } from './parts.js';
import { moment, now, size } from './text.js';

let last = 0;

/** Puts a job on top of the list. `files` need a name and a size, the rest is the caller's. */
export function createJob(app, job) {
  const fresh = { id: `job-${++last}`, at: now(), state: 'running', ...job };
  app.update((state) => state.jobs.unshift(fresh));
  return fresh;
}

/**
 * Sends what is not done yet. The link breaks once before file `breakAt`, file `cutAt` is
 * refused once: a retry must go through, otherwise the mockup has no way out.
 */
export function send(app, job, { breakAt, cutAt, reason, accept, finish, delay = 240 }) {
  job.state = 'running';
  const waiting = job.files.filter((file) => file.state !== 'done');
  const steps = waiting.map((file) => (stop) => {
    const at = job.files.indexOf(file);
    if (!job.broken && at === breakAt) {
      job.broken = true;
      job.state = 'stopped';
      stop();
    } else if (!job.cut && at === cutAt) {
      job.cut = true;
      file.state = 'failed';
      file.note = reason;
    } else {
      file.state = 'done';
      file.note = accept(file);
    }
  });
  run(app, steps, delay, () => {
    const failed = job.files.filter((file) => file.state === 'failed').length;
    job.state = failed ? 'partial' : 'done';
    finish(failed);
  });
}

const STATES = {
  running: ['info', 'Идёт'],
  stopped: ['warn', 'Прервано'],
  partial: ['warn', 'Не полностью'],
  done: ['ok', 'Готово'],
};
const FILE_STATES = { wait: 'В очереди', failed: 'Не принят', done: 'Принят' };

export function counts(job) {
  const count = (state) => job.files.filter((file) => file.state === state).length;
  return { total: job.files.length, done: count('done'), failed: count('failed') };
}

export function jobCard(job, { sign, title, text, actions }) {
  const { total, done } = counts(job);
  const [tone, label] = STATES[job.state];
  return h('li', { key: job.id, class: 'pa-panel job' }, [
    h('div', { class: 'job-head' }, [
      icon(sign),
      h('div', { class: 'grow' }, [
        h('b', null, title),
        h('p', { class: 'note', role: 'status' }, text),
      ]),
      badge(tone, label),
    ]),
    job.state === 'done' ? null : progress(done / total, `Передано файлов, ${job.title}`),
    h('div', { class: 'row' }, actions),
    h('details', { class: 'plain-details', open: job.state !== 'done' }, [
      h('summary', null, `Файлы: ${total}`),
      h(
        'ul',
        { class: 'job-files' },
        job.files.map((file) =>
          h('li', { key: file.name, 'data-state': file.state }, [
            h('span', { class: 'mono' }, file.name),
            h('span', { class: 'mono muted' }, size(file.mb)),
            h('span', null, file.note ?? FILE_STATES[file.state]),
          ]),
        ),
      ),
    ]),
    h('p', { class: 'note' }, `${job.by}, ${moment(job.at)}`),
  ]);
}
