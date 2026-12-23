/** The frame of a product: side navigation, top row, content and tabs of a narrow screen. */
import mark from '../../../../apps/web/brand/arkvory.svg';
import { h, icon } from './dom.js';
import { demoBar, demoPanel } from './demo.js';
import { toasts } from './overlay.js';
import { person } from './parts.js';

const MARK = `data:image/svg+xml,${encodeURIComponent(mark)}`;

export const link = (...path) => `#/${path.map(encodeURIComponent).join('/')}`;

function navItem({ label, sign, href, current, count }) {
  return h(
    'a',
    { key: href, class: 'pa-nav-item', href, 'aria-current': current ? 'page' : null },
    [
      icon(sign),
      h('span', null, label),
      count ? h('span', { class: 'pa-num', 'aria-label': `: ${count}` }, count) : null,
    ],
  );
}

function side({ name, caption, groups, who }) {
  return h('aside', { class: 'pa-console-side' }, [
    h('a', { class: 'pa-console-brand', href: '#/' }, [
      h('img', { src: MARK, alt: '', width: 30, height: 30 }),
      h('div', null, [h('b', null, name), h('span', null, caption)]),
    ]),
    groups.map((group) =>
      h('nav', { key: group.title, class: 'pa-nav', 'aria-label': group.title }, [
        h('h2', { class: 'pa-section-title' }, group.title),
        group.items.filter(Boolean).map(navItem),
      ]),
    ),
    h('div', { class: 'pa-console-foot' }, [
      person(who.name),
      h('div', null, [h('b', null, who.name), h('span', null, who.note)]),
    ]),
  ]);
}

function tabbar(items) {
  return h(
    'nav',
    { class: 'tabbar', 'aria-label': 'Разделы' },
    items
      .filter(Boolean)
      .map(({ label, short, sign, href, current }) =>
        h('a', { key: href, href, 'aria-current': current ? 'page' : null }, [
          icon(sign, 20),
          h('span', null, short ?? label),
        ]),
      ),
  );
}

export function frame(app, demo, page) {
  const { state } = app;
  return h('div', { class: 'mockup', 'data-panel': state.panel }, [
    h('a', { class: 'skip', href: '#main', onClick: skip }, 'К содержимому'),
    demoBar(app, demo),
    h('div', { class: 'pa-console' }, [
      side(page),
      h('div', { class: 'pa-console-body' }, [
        h('header', { class: 'pa-console-top' }, [
          page.back
            ? h(
                'a',
                { class: 'top-back', href: page.back, 'aria-label': 'Назад' },
                icon('arrow-left'),
              )
            : null,
          h('h1', null, page.title),
          h('div', { key: `tools-${page.title}`, class: 'pa-console-tools' }, page.tools),
        ]),
        h(
          'main',
          { id: 'main', class: `pa-console-main ${page.look ?? ''}`, tabindex: '-1' },
          page.content,
        ),
      ]),
    ]),
    tabbar(page.tabs),
    demoPanel(app, demo),
    page.dialog,
    toasts(app),
  ]);
}

function skip(event) {
  event.preventDefault();
  document.getElementById('main').focus();
}
