import { type RefObject } from 'react'
import { IconCheck, IconClipboard, IconSessions } from './Icons'
import { ROLE_OPTIONS, type AccountRole } from '../lib/roles'

interface AccountRoleSelectorProps {
  idPrefix: string
  name: string
  legend: string
  helperText?: string
  value: AccountRole | null
  onChange: (role: AccountRole) => void
  error?: string | null
  disabled?: boolean
  firstRadioRef?: RefObject<HTMLInputElement | null>
}

export function AccountRoleSelector({
  idPrefix,
  name,
  legend,
  helperText,
  value,
  onChange,
  error,
  disabled = false,
  firstRadioRef,
}: AccountRoleSelectorProps) {
  const errorId = `${idPrefix}-error`
  const helperId = `${idPrefix}-help`
  const describedBy = error ? errorId : helperText ? helperId : undefined

  return (
    <fieldset
      className={error ? 'role-fieldset role-fieldset--error' : 'role-fieldset'}
      aria-describedby={describedBy}
      aria-invalid={error ? 'true' : 'false'}
      disabled={disabled}
    >
      <legend className="role-fieldset__legend">{legend}</legend>

      <div className="role-grid">
        {ROLE_OPTIONS.map((option, index) => {
          const isSelected = value === option.value
          const inputId = `${idPrefix}-${option.value}`

          return (
            <label
              key={option.value}
              htmlFor={inputId}
              className={
                isSelected ? 'role-option role-option--selected' : 'role-option'
              }
              data-role={option.value}
              data-selected={isSelected ? 'true' : 'false'}
            >
              <input
                ref={index === 0 ? firstRadioRef : undefined}
                id={inputId}
                type="radio"
                name={name}
                value={option.value}
                checked={isSelected}
                onChange={() => onChange(option.value)}
                className="role-option__input sr-only"
                aria-invalid={error ? 'true' : 'false'}
                required
                disabled={disabled}
              />

              <span className="role-option__surface">
                <span className="role-option__top">
                  <span className="role-option__icon" aria-hidden="true">
                    {option.value === 'instructor' ? (
                      <IconSessions size={18} />
                    ) : (
                      <IconClipboard size={18} />
                    )}
                  </span>

                  <span
                    className={
                      isSelected
                        ? 'role-option__ring role-option__ring--checked'
                        : 'role-option__ring'
                    }
                    aria-hidden="true"
                  >
                    {isSelected && <IconCheck size={12} />}
                  </span>
                </span>

                <span className="role-option__copy">
                  <span className="role-option__badge">{option.badge}</span>
                  <span className="role-option__title">{option.label}</span>
                  <span className="role-option__desc">{option.summary}</span>
                </span>
              </span>
            </label>
          )
        })}
      </div>

      {error ? (
        <p id={errorId} className="field__error" role="alert">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="field__helper">
          {helperText}
        </p>
      ) : null}
    </fieldset>
  )
}
