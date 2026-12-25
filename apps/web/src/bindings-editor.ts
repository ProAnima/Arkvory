import { servicePermissionNames } from '@proanima/arkvory-contracts';
import type { ServiceBindingResponse } from '@proanima/arkvory-contracts';
import { UiError } from './feedback.js';
import { command, disclosure, field, node } from './management-dom.js';

type Permission = (typeof servicePermissionNames)[number];
const readPermissions: readonly Permission[] = [
  'repository.read',
  'artifact.read',
  'artifact.list',
  'content.read',
  'package.read',
  'asset.read',
  'annotation.read',
];
const publishPermissions: readonly Permission[] = [
  ...readPermissions,
  'upload.create',
  'upload.read',
  'upload.write',
  'upload.complete',
  'upload.cancel',
  'job.read',
  'package.publish',
  'asset.write',
  'annotation.write',
];
let sequence = 0;
export class BindingsEditor {
  readonly root = node('div', undefined, 'binding-editor');
  private readonly rows = node('div', undefined, 'management-stack');
  private readonly add = command('bindingAdd', () => {
    this.append();
  });
  constructor(
    private readonly limit = 64,
    private readonly allowed?: () => readonly ServiceBindingResponse[],
  ) {
    this.root.append(this.rows, this.add);
  }
  set(values: readonly ServiceBindingResponse[]) {
    this.rows.replaceChildren();
    for (const value of values) this.append(value);
    this.add.disabled = values.length >= this.limit;
  }
  /** One row to start from: this repository, for reading. */
  suggest(repository: string) {
    this.set(
      repository
        ? [{ resource: { kind: 'repository', id: repository }, actions: readPermissions }]
        : [],
    );
  }
  read(): readonly ServiceBindingResponse[] {
    const bindings: ServiceBindingResponse[] = [];
    for (const row of this.rows.children) {
      const id = row.querySelector('input')?.value.trim() ?? '';
      const actions = servicePermissionNames.filter(
        (action) =>
          row.querySelector<HTMLInputElement>(`input[data-permission="${action}"]`)?.checked,
      );
      if (
        !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) ||
        !actions.length ||
        bindings.some((b) => b.resource.id === id)
      )
        throw new UiError('bindingInvalid');
      bindings.push({ resource: { kind: 'repository', id }, actions });
    }
    return bindings;
  }
  private append(value?: ServiceBindingResponse) {
    if (this.rows.childElementCount >= this.limit) return;
    const row = node('div', undefined, 'binding-row');
    const repository = field(`binding-${String(++sequence)}`, 'repository');
    repository.input.value = value?.resource.id ?? '';
    repository.input.required = true;
    repository.input.pattern = '[a-z0-9][a-z0-9_-]{0,63}';
    repository.input.setAttribute('list', 'repository-options');
    const choices = disclosure('bindingPermissions');
    const grid = node('div', undefined, 'permission-grid');
    const checks = new Map<Permission, HTMLInputElement>();
    for (const permission of servicePermissionNames) {
      const label = node('label', undefined, 'permission-choice');
      const check = node('input');
      check.type = 'checkbox';
      check.dataset['permission'] = permission;
      check.checked = value?.actions.includes(permission) ?? false;
      label.title = permission;
      label.append(check, node('span', `permission.${permission}`));
      grid.append(label);
      checks.set(permission, check);
    }
    choices.append(grid);
    const updateAllowed = () => {
      const allowed = this.allowed?.();
      for (const [permission, check] of checks) {
        check.disabled =
          allowed !== undefined &&
          !allowed.some(
            (binding) =>
              binding.resource.id === repository.input.value.trim() &&
              binding.actions.includes(permission),
          );
        if (check.disabled) check.checked = false;
      }
    };
    repository.input.addEventListener('input', updateAllowed);
    updateAllowed();
    const presets: (readonly [HTMLButtonElement, readonly Permission[]])[] = [];
    // The pressed button says which set the row holds; single rights chosen by hand press none.
    const showPreset = () => {
      for (const [button, permissions] of presets)
        button.setAttribute(
          'aria-pressed',
          String(
            [...checks].every(
              ([permission, check]) =>
                check.checked === (!check.disabled && permissions.includes(permission)),
            ) && [...checks.values()].some((check) => check.checked),
          ),
        );
    };
    const preset = (key: 'bindingRead' | 'bindingPublish', permissions: readonly Permission[]) => {
      const button = command(
        key,
        () => {
          apply(permissions);
        },
        'secondary small',
      );
      presets.push([button, permissions]);
      return button;
    };
    const apply = (permissions: readonly Permission[]) => {
      for (const [permission, check] of checks)
        check.checked = !check.disabled && permissions.includes(permission);
      showPreset();
    };
    grid.addEventListener('change', showPreset);
    repository.input.addEventListener('input', showPreset);
    const actions = node('div', undefined, 'management-actions');
    actions.append(
      preset('bindingRead', readPermissions),
      preset('bindingPublish', publishPermissions),
      command(
        'bindingNone',
        () => {
          apply([]);
        },
        'ghost small',
      ),
      command(
        'bindingRemove',
        () => {
          row.remove();
          this.add.disabled = false;
          this.add.focus();
        },
        'ghost small',
      ),
    );
    actions.classList.add('binding-presets');
    showPreset();
    row.append(repository.label, actions, choices);
    this.rows.append(row);
    this.add.disabled = this.rows.childElementCount >= this.limit;
    if (!value) repository.input.focus();
  }
}
