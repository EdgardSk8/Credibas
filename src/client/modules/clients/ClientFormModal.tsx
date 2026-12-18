import { useEffect, useState } from 'react';
import { Plus, StickyNote, Trash2, User, Users } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { PhoneField } from '../../components/ui/PhoneField';
import { Field, FieldHint, Input, Select } from '../../components/ui/Field';
import { api, errorMessage } from '../../lib/api';
import { useToast } from '../../components/ui/Toasts';
import { clientStatus } from '../../lib/status';
import type { ClientSummary, ClientReference } from '@shared/types';

interface ClientFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (clientId?: string) => void;
  client?: ClientSummary | null;
}

interface FormState {
  fullName: string;
  identification: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  references: ClientReference[];
  status: 'active' | 'inactive' | 'blocked';
}

const emptyForm: FormState = {
  fullName: '',
  identification: '',
  phone: '',
  email: '',
  address: '',
  notes: '',
  references: [],
  status: 'active',
};

const STATUS_OPTIONS = (['active', 'inactive', 'blocked'] as const).map((value) => ({
  value,
  label: clientStatus[value].label,
}));

const CEDULA_NICA_REGEX = /^\d{3}-\d{6}-\d{4}[A-Z]$/;

/** Formatea una cédula nicaragüense: 3-6-4 dígitos y una única letra final. */
function formatCedulaNica(raw: string): string {
  let digits = '';
  let letter = '';
  for (const char of raw.toUpperCase()) {
    if (/\d/.test(char)) {
      if (!letter && digits.length < 13) digits += char;
    } else if (/[A-Z]/.test(char)) {
      if (!letter && digits.length === 13) letter = char;
    }
  }
  let formatted = digits.slice(0, 3);
  if (digits.length > 3) formatted += `-${digits.slice(3, 9)}`;
  if (digits.length > 9) formatted += `-${digits.slice(9, 13)}`;
  return formatted + letter;
}

function isCedulaNica(value: string): boolean {
  return CEDULA_NICA_REGEX.test(value.trim().toUpperCase());
}

export function ClientFormModal({ open, onClose, onSaved, client }: ClientFormModalProps) {
  const toast = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [cedulaNica, setCedulaNica] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (client) {
      setForm({
        fullName: client.fullName,
        identification: client.identification ?? '',
        phone: client.phone ?? '',
        email: client.email ?? '',
        address: client.address ?? '',
        notes: client.notes ?? '',
        references: client.references ?? [],
        status: client.status,
      });
      setCedulaNica(isCedulaNica(client.identification ?? ''));
    } else {
      setForm(emptyForm);
      setCedulaNica(false);
    }
    setErrors({});
  }, [open, client]);

  const updateReference = (index: number, patch: Partial<ClientReference>) => {
    setForm((current) => ({
      ...current,
      references: current.references.map((reference, position) =>
        position === index ? { ...reference, ...patch } : reference,
      ),
    }));
  };

  const addReference = () => {
    setForm((current) => ({
      ...current,
      references: [...current.references, { name: '', phone: '', relationship: '' }],
    }));
  };

  const removeReference = (index: number) => {
    setForm((current) => ({
      ...current,
      references: current.references.filter((_, position) => position !== index),
    }));
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});

    const nextErrors: Record<string, string> = {};
    if (form.fullName.trim().length < 2) nextErrors.fullName = 'El nombre es obligatorio';
    if (cedulaNica && !isCedulaNica(form.identification)) {
      nextErrors.identification = 'Ingresa una cédula válida (001-123456-0001A)';
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) nextErrors.email = 'Correo inválido';
    if (form.references.some((reference) => !reference.name.trim())) {
      nextErrors.references = 'Cada referencia necesita un nombre';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        fullName: form.fullName.trim(),
        identification: form.identification.trim() || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
        status: form.status,
        references: form.references.map((reference) => ({
          name: reference.name.trim(),
          phone: reference.phone?.trim() || undefined,
          relationship: reference.relationship?.trim() || undefined,
          address: reference.address?.trim() || undefined,
        })),
      };

      if (client) {
        await api.patch(`/api/clients/${client.id}`, payload);
        toast.success('Cliente actualizado.');
        onSaved(client.id);
      } else {
        const response = await api.post<{ clientId: string }>('/api/clients', payload);
        toast.success('Cliente registrado.');
        onSaved(response.clientId);
      }
      onClose();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={client ? 'Editar cliente' : 'Nuevo cliente'}
      subtitle={client ? client.code : undefined}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={onSubmit} loading={saving}>
            {client ? 'Guardar cambios' : 'Registrar cliente'}
          </Button>
        </>
      }
    >
      <form className="stack client-form" onSubmit={onSubmit} noValidate>
        <section className="client-detail-card">
          <h3 className="client-detail-title">
            <User size={14} /> Datos del usuario
          </h3>
          <div className="stack">
            <div className="field-grid">
              <Input
                label="Nombre completo"
                required
                value={form.fullName}
                error={errors.fullName}
                onChange={(event) => setForm({ ...form, fullName: event.target.value })}
                placeholder="María López"
              />
              <Field label="Identificación" hint="Cédula, RUC o pasaporte" error={errors.identification}>
                {(id) => (
                  <div className="id-field">
                    <input
                      id={id}
                      className="input"
                      value={form.identification}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          identification: cedulaNica ? formatCedulaNica(event.target.value) : event.target.value,
                        })
                      }
                      placeholder={cedulaNica ? '001-123456-0001A' : 'Cédula, RUC o pasaporte'}
                      inputMode={cedulaNica ? 'numeric' : undefined}
                      maxLength={cedulaNica ? 16 : undefined}
                      aria-invalid={errors.identification ? 'true' : undefined}
                      aria-describedby={errors.identification ? `${id}-error` : undefined}
                    />
                    <label className="check-pill">
                      <input
                        type="checkbox"
                        className="visually-hidden"
                        checked={cedulaNica}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setCedulaNica(checked);
                          if (checked) {
                            setForm((current) => ({
                              ...current,
                              identification: formatCedulaNica(current.identification),
                            }));
                          }
                        }}
                      />
                      <span>Cédula nica</span>
                    </label>
                  </div>
                )}
              </Field>
            </div>

            <div className="field-grid">
              <PhoneField
                value={form.phone}
                onChange={(phone) => setForm({ ...form, phone })}
              />
              <Input
                label="Correo"
                type="email"
                value={form.email}
                error={errors.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                placeholder="cliente@correo.com"
              />
            </div>

            <div className="field-grid">
              <Input
                label="Dirección"
                value={form.address}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
                placeholder="Barrio, municipio, referencias"
              />
              <Select
                label="Estado"
                value={form.status}
                options={STATUS_OPTIONS}
                hint="Bloqueado impide crear préstamos nuevos."
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as FormState['status'] })
                }
              />
            </div>
          </div>
        </section>

        <section className="client-detail-card">
          <div className="client-detail-card-head">
            <h3 className="client-detail-title">
              <Users size={14} /> Referencias personales
              <FieldHint
                text="Personas que puedan dar referencia del cliente."
                label="Referencias personales"
              />
            </h3>
            <Button variant="ghost" size="sm" className="btn-badge" icon={<Plus size={14} />} onClick={addReference}>
              Agregar referencia
            </Button>
          </div>
          <Field error={errors.references}>
            {() =>
              form.references.length === 0 ? (
                <p className="field-hint">Sin referencias registradas.</p>
              ) : (
                <div className="stack" style={{ gap: '0.6rem' }}>
                  {form.references.map((reference, index) => (
                    <div key={index} className="reference-row">
                      <Input
                        label="Nombre"
                        value={reference.name}
                        onChange={(event) => updateReference(index, { name: event.target.value })}
                      />
                      <Input
                        label="Teléfono"
                        value={reference.phone ?? ''}
                        onChange={(event) => updateReference(index, { phone: event.target.value })}
                      />
                      <div className="reference-row-actions">
                        <Input
                          label="Relación"
                          value={reference.relationship ?? ''}
                          onChange={(event) => updateReference(index, { relationship: event.target.value })}
                          fieldClassName="grow"
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => removeReference(index)}
                          aria-label="Quitar referencia"
                        >
                          <Trash2 size={15} />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            }
          </Field>
        </section>

        <section className="client-detail-card">
          <h3 className="client-detail-title">
            <StickyNote size={14} /> Notas internas
            <FieldHint text="Visible solo para tu equipo." label="Notas internas" />
          </h3>
          <Input
            aria-label="Notas internas"
            value={form.notes}
            onChange={(event) => setForm({ ...form, notes: event.target.value })}
            placeholder="Solo visible para tu equipo."
          />
        </section>

        <button type="submit" className="visually-hidden" tabIndex={-1} aria-hidden="true" />
      </form>
    </Modal>
  );
}
