/**
 * Scoped component styles. Every color uses a DSH theme alias token so the
 * controls follow light and dark themes without host stylesheet changes.
 */

export const CSS = `
.rl-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 240px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.rl-chip:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
}
.rl-chip:focus-visible,
.rl-button:focus-visible,
.rl-icon-button:focus-visible,
.rl-input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.rl-chip-icon {
  flex: none;
  width: 14px;
  height: 14px;
}
.rl-chip-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rl-chip-badge {
  flex: none;
  padding: 2px 5px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 10px;
  line-height: 12px;
  white-space: nowrap;
}
.rl-chip-badge-override {
  color: var(--dsw-alias-brand-primary);
  box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary);
}
.rl-dialog {
  width: min(460px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  margin: auto;
  padding: 0;
  overflow: auto;
  box-sizing: border-box;
  border: 0;
  border-radius: var(--dsw-radius-panel);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-prominent);
  font-family: inherit;
}
.rl-dialog:focus {
  outline: none;
}
.rl-dialog::backdrop {
  background: var(--dsw-alias-bg-mask-1);
  backdrop-filter: var(--dsw-mask-blur);
}
.rl-dialog-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px 24px 24px;
}
.rl-dialog-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.rl-dialog-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
}
.rl-dialog-desc {
  margin: 6px 0 0;
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-secondary);
}
.rl-icon-button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 20px;
  line-height: 24px;
  cursor: pointer;
}
@media (hover: hover) {
  .rl-icon-button:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.rl-choices {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rl-choice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
  cursor: pointer;
}
@media (hover: hover) {
  .rl-choice:hover:not([data-disabled='true']) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}
.rl-choice-selected {
  border-color: var(--dsw-alias-brand-primary);
}
.rl-choice[data-disabled='true'] {
  cursor: default;
  opacity: 0.7;
}
.rl-choice input[type='radio'] {
  flex: none;
  margin: 2px 0 0;
  accent-color: var(--dsw-alias-brand-primary);
}
.rl-choice-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.rl-choice-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 19px;
}
.rl-choice-note,
.rl-dialog-scope,
.rl-settings-scope {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.rl-inline-value {
  margin: 2px 0 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.rl-inline-value strong {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.rl-language-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 5px;
}
.rl-small-label {
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.rl-input {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
}
.rl-input::placeholder {
  color: var(--dsw-alias-label-secondary);
  opacity: 0.8;
}
.rl-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 2px;
}
.rl-button {
  appearance: none;
  padding: 6px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  cursor: pointer;
}
.rl-button:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.rl-button-primary {
  border-color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-label-primary);
  color: var(--dsw-alias-bg-base);
}
.rl-button-primary:hover:not(:disabled) {
  background: var(--dsw-alias-label-primary);
  opacity: 0.9;
}
.rl-button:disabled,
.rl-icon-button:disabled,
.rl-chip:disabled {
  cursor: default;
  opacity: 0.55;
}
.rl-error {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
.rl-settings {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 720px;
  color: var(--dsw-alias-label-primary);
}
.rl-settings-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rl-settings-title {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
}
.rl-settings-intro {
  margin: 0;
  font-size: 14px;
  line-height: 22px;
  color: var(--dsw-alias-label-secondary);
}
.rl-settings-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.rl-card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 16px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
}
.rl-fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.rl-fieldset legend {
  padding: 0;
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
}
.rl-fieldset-hint {
  margin: 4px 0 10px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.rl-divider {
  width: 100%;
  margin: 0;
  border: 0;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.rl-check-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
}
.rl-check-row input[type='checkbox'] {
  flex: none;
  margin: 2px 0 0;
  accent-color: var(--dsw-alias-brand-primary);
}
.rl-check-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.rl-check-title {
  font-size: 13px;
  font-weight: 500;
  line-height: 19px;
}
.rl-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.rl-notice {
  font-size: 12px;
  line-height: 18px;
}
.rl-notice-success {
  color: var(--dsw-alias-state-success-primary);
}
.rl-notice-error {
  color: var(--dsw-alias-state-error-primary);
}
.rl-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.rl-settings-message {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-secondary);
}
@media (max-width: 520px) {
  .rl-dialog-form {
    padding: 18px 16px 16px;
  }
  .rl-dialog-footer {
    flex-wrap: wrap;
  }
  .rl-dialog-footer .rl-button {
    flex: 1;
  }
  .rl-card {
    padding: 12px;
  }
}
`
