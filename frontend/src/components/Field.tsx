/**
 * The template's form controls: a label, the control, its hint and its error.
 *
 * The error replaces nothing: the hint stays readable, and both are tied to the
 * control with `aria-describedby` so they are read out with it.
 */

import {
  useId,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";

import { capitalizeFirst } from "@/lib/text";

interface Described {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
}

interface ControlProps {
  id: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
}

export function Frame({
  label,
  error,
  hint,
  required,
  children,
}: Described & { required?: boolean | undefined; children: (props: ControlProps) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="field" data-invalid={Boolean(error)}>
      <label htmlFor={id}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": describedBy })}
      {hint ? (
        <span className="hint" id={hintId}>
          {hint}
        </span>
      ) : null}
      {error ? (
        <span className="err" id={errorId}>
          {error}
        </span>
      ) : null}
    </div>
  );
}

export type TextFieldProps = Described &
  InputHTMLAttributes<HTMLInputElement> & {
    /** A name: its first letter is put in capitals as it is typed. */
    capitalize?: boolean;
  };

export function TextField({ label, error, hint, capitalize, onChange, ...input }: TextFieldProps) {
  function change(event: ChangeEvent<HTMLInputElement>) {
    const box = event.currentTarget;
    const next = capitalize ? capitalizeFirst(box.value) : box.value;
    if (next !== box.value) {
      const { selectionStart, selectionEnd } = box;
      box.value = next;
      box.setSelectionRange(selectionStart, selectionEnd);
    }
    onChange?.(event);
  }

  return (
    <Frame label={label} error={error} hint={hint} required={input.required}>
      {(control) => <input type="text" {...input} {...control} onChange={change} />}
    </Frame>
  );
}

export type SelectFieldProps = Described &
  SelectHTMLAttributes<HTMLSelectElement> & {
    /** A button beside the control, such as "new record". */
    action?: ReactNode;
  };

export function SelectField({ label, error, hint, action, children, ...select }: SelectFieldProps) {
  return (
    <Frame label={label} error={error} hint={hint} required={select.required}>
      {(control) => {
        const element = (
          <select {...select} {...control}>
            {children}
          </select>
        );
        return action ? (
          <div className="with-action">
            {element}
            {action}
          </div>
        ) : (
          element
        );
      }}
    </Frame>
  );
}

export function CheckField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      {label}
    </label>
  );
}
