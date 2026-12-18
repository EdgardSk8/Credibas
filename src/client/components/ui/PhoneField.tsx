import { useMemo, useState } from 'react';
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/min';
import { Field } from './Field';
import { SearchSelect, type SearchSelectOption } from './SearchSelect';

const DEFAULT_COUNTRY: CountryCode = 'NI';

/** Longitud máxima de dígitos nacionales por país (15 es el límite E.164). */
const NATIONAL_DIGITS_MAX: Partial<Record<CountryCode, number>> = { NI: 8 };

const regionNames =
  typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['es'], { type: 'region' }) : null;

const flagFor = (code: string) =>
  code.replace(/./g, (letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)));

/**
 * Temporalmente solo Centroamérica. Para volver a mostrar todos los países,
 * vaciar esta lista (se usa para filtrar `getCountries()`).
 */
const CENTRAL_AMERICA: readonly CountryCode[] = ['GT', 'BZ', 'HN', 'SV', 'NI', 'CR', 'PA'];

const COUNTRIES = getCountries()
  .filter((code) => CENTRAL_AMERICA.includes(code))
  .map((code) => ({
    code,
    callingCode: getCountryCallingCode(code),
    name: regionNames?.of(code) ?? code,
  }))
  .sort((a, b) => a.name.localeCompare(b.name, 'es'));

const COUNTRY_OPTIONS: SearchSelectOption[] = COUNTRIES.map((item) => ({
  value: item.code,
  label: `${flagFor(item.code)} +${item.callingCode}`,
  description: item.name,
  searchText: `${item.name} ${item.code} +${item.callingCode} ${item.callingCode}`,
}));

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
    let digits = raw.replace(/\D/g, '');
    if (!digits) {
      onChange('');
      return;
    }
    // Si se pega un número con prefijo internacional, conserva solo la parte nacional.
    if (/^\s*(\+|00)/.test(raw)) {
      const international = parsePhoneNumberFromString(raw.replace(/^(\s*)00/, '$1+'));
      if (international) digits = international.nationalNumber;
    }
    digits = digits.slice(0, NATIONAL_DIGITS_MAX[country] ?? 15);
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
    <Field hint={hint} error={error} className={fieldClassName}>
      {(id) => (
        <div className="phone-field">
          <div className="phone-field-col phone-field-col-country">
            <label className="field-label" htmlFor={`${id}-country`}>
              País
            </label>
            <SearchSelect
              id={`${id}-country`}
              value={country}
              options={COUNTRY_OPTIONS}
              ariaLabel="País del teléfono"
              searchPlaceholder="Buscar país…"
              onChange={(next) => handleCountry(next as CountryCode)}
            />
          </div>
          <div className="phone-field-col phone-field-col-number">
            <label className="field-label" htmlFor={id}>
              Teléfono {required && <span className="req">*</span>}
            </label>
            <input
              id={id}
              className="input"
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
        </div>
      )}
    </Field>
  );
}
