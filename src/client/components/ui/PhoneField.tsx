import { useMemo, useState } from 'react';
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/min';
import { Field } from './Field';

const DEFAULT_COUNTRY: CountryCode = 'NI';

const regionNames =
  typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['es'], { type: 'region' }) : null;

const flagFor = (code: string) =>
  code.replace(/./g, (letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)));

const COUNTRIES = getCountries()
  .map((code) => ({
    code,
    callingCode: getCountryCallingCode(code),
    name: regionNames?.of(code) ?? code,
  }))
  .sort((a, b) => a.name.localeCompare(b.name, 'es'));

/** País de un número guardado en formato internacional. */
function countryFromValue(value: string): CountryCode | null {
  if (!value.startsWith('+')) return null;
  return parsePhoneNumberFromString(value)?.country ?? null;
}

/** Número tal como se escribe dentro del país (sin prefijo). */
function nationalDigits(value: string, country: CountryCode): string {
  if (!value) return '';
  const parsed = parsePhoneNumberFromString(value, country);
  return parsed ? parsed.nationalNumber : value.replace(/\D/g, '');
}

function displayValue(value: string, country: CountryCode): string {
  if (!value) return '';
  const parsed = parsePhoneNumberFromString(value, country);
  return parsed ? parsed.formatNational() : value;
}

interface PhoneFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  placeholder?: string;
  fieldClassName?: string;
}

/**
 * Teléfono con selector de país: el prefijo se elige primero y el número se
 * formatea según el país. Se guarda en formato internacional (`+505 8888 8888`).
 */
export function PhoneField({
  label,
  value,
  onChange,
  error,
  hint,
  required,
  placeholder = '8888 8888',
  fieldClassName,
}: PhoneFieldProps) {
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(
    () => countryFromValue(value) ?? DEFAULT_COUNTRY,
  );
  const country = useMemo(() => countryFromValue(value) ?? selectedCountry, [value, selectedCountry]);

  const handleNumber = (raw: string) => {
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      onChange('');
      return;
    }
    const parsed = parsePhoneNumberFromString(digits, country);
    onChange(parsed?.isValid() ? parsed.formatInternational() : new AsYouType(country).input(digits));
  };

  const handleCountry = (next: CountryCode) => {
    setSelectedCountry(next);
    const digits = nationalDigits(value, country);
    if (!digits) return;
    const parsed = parsePhoneNumberFromString(digits, next);
    onChange(parsed?.isValid() ? parsed.formatInternational() : new AsYouType(next).input(digits));
  };

  return (
    <Field label={label} hint={hint} error={error} required={required} className={fieldClassName}>
      {(id) => (
        <div className="phone-field">
          <select
            className="select phone-field-country"
            aria-label="País del teléfono"
            value={country}
            onChange={(event) => handleCountry(event.target.value as CountryCode)}
          >
            {COUNTRIES.map((item) => (
              <option key={item.code} value={item.code} title={item.name}>
                {`${flagFor(item.code)} +${item.callingCode}`}
              </option>
            ))}
          </select>
          <input
            id={id}
            className="input phone-field-number"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder={placeholder}
            value={displayValue(value, country)}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => handleNumber(event.target.value)}
          />
        </div>
      )}
    </Field>
  );
}
