import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Boxes, Plus } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Button } from '../../components/ui/Button';
import { LoadingBlock } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { Checkbox, Input, Select, Textarea } from '../../components/ui/Field';
import { api, errorMessage } from '../../lib/api';
import { money } from '../../lib/format';
import { useToast } from '../../components/ui/Toasts';
import { PLAN_METRICS, planMetricLabel } from '@shared/plans/metrics';
import { centsToDecimalString, parseMoneyToCents } from '@shared/finance/money';
import type { CatalogAddonSummary, CatalogModuleSummary } from '@shared/types';

interface CatalogResponse {
  modules: CatalogModuleSummary[];
  addons: CatalogAddonSummary[];
  plans: Array<{ key: string; name: string; isActive: boolean }>;
}

/** Opciones del selector de mÃ©tricas (vocabulario Ãºnico de @shared/plans/metrics). */
const METRICS = PLAN_METRICS.map(({ metric, label }) => ({ value: metric, label }));

interface ModuleFormState {
  id?: string;
  key: string;
  name: string;
  description: string;
  priceMonthly: string;
  priceYearly: string;
  isCore: boolean;
  isActive: boolean;
  sortOrder: string;
  features: string;
  dependencyKeys: string[];
  planKeys: string[];
}

interface AddonFormState {
  id?: string;
  key: string;
  name: string;
  description: string;
  metric: string;
  unitAmount: string;
  unitLabel: string;
  priceMonthly: string;
  priceYearly: string;
  isActive: boolean;
  sortOrder: string;
  plans: Record<string, string>;
}

function emptyModule(): ModuleFormState {
  return {
    key: '',
    name: '',
    description: '',
    priceMonthly: '0',
    priceYearly: '0',
    isCore: false,
    isActive: true,
    sortOrder: '0',
    features: '',
    dependencyKeys: [],
    planKeys: [],
  };
}

function emptyAddon(plans: CatalogResponse['plans']): AddonFormState {
  return {
    key: '',
    name: '',
    description: '',
    metric: 'clients',
    unitAmount: '100',
    unitLabel: '',
    priceMonthly: '0',
    priceYearly: '0',
    isActive: true,
    sortOrder: '0',
    plans: Object.fromEntries(plans.map((plan) => [plan.key, '0'])),
  };
}

export function AdminCatalogPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [moduleForm, setModuleForm] = useState<ModuleFormState | null>(null);
  const [addonForm, setAddonForm] = useState<AddonFormState | null>(null);
  const [saving, setSaving] = useState(false);

  const query = useQuery({
    queryKey: ['admin-catalog'],
    queryFn: () => api.get<CatalogResponse>('/api/admin/catalog'),
  });

  const plans = query.data?.plans ?? [];
  const planName = useMemo(
    () => Object.fromEntries(plans.map((plan) => [plan.key, plan.name])) as Record<string, string>,
    [plans],
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-catalog'] });

  const openNewModule = () => setModuleForm(emptyModule());
  const openEditModule = (module: CatalogModuleSummary) =>
    setModuleForm({
      id: module.id,
      key: module.key,
      name: module.name,
      description: module.description ?? '',
      priceMonthly: centsToDecimalString(module.priceMonthlyCents),
      priceYearly: centsToDecimalString(module.priceYearlyCents),
      isCore: module.isCore,
      isActive: module.isActive,
      sortOrder: String(module.sortOrder),
      features: module.features.join('\n'),
      dependencyKeys: module.dependencyKeys,
      planKeys: module.planKeys,
    });

  const openNewAddon = () => setAddonForm(emptyAddon(plans));
  const openEditAddon = (addon: CatalogAddonSummary) =>
    setAddonForm({
      id: addon.id,
      key: addon.key,
      name: addon.name,
      description: addon.description ?? '',
      metric: addon.metric,
      unitAmount: String(addon.unitAmount),
      unitLabel: addon.unitLabel,
      priceMonthly: centsToDecimalString(addon.priceMonthlyCents),
      priceYearly: centsToDecimalString(addon.priceYearlyCents),
      isActive: addon.isActive,
      sortOrder: String(addon.sortOrder),
      plans: Object.fromEntries(
        plans.map((plan) => [
          plan.key,
          String(addon.plans.find((item) => item.planKey === plan.key)?.maxQuantity ?? 0),
        ]),
      ),
    });

  const saveModule = async () => {
    if (!moduleForm) return;
    setSaving(true);
    try {
      const payload = {
        key: moduleForm.key.trim(),
        name: moduleForm.name.trim(),
        description: moduleForm.description.trim() || null,
        priceMonthlyCents: parseMoneyToCents(moduleForm.priceMonthly),
        priceYearlyCents: parseMoneyToCents(moduleForm.priceYearly),
        isCore: moduleForm.isCore,
        isActive: moduleForm.isActive,
        sortOrder: Number(moduleForm.sortOrder) || 0,
        features: moduleForm.features.split('\n').map((item) => item.trim()).filter(Boolean),
        dependencyKeys: moduleForm.dependencyKeys,
        planKeys: moduleForm.planKeys,
      };
      if (moduleForm.id) {
        await api.patch(`/api/admin/modules/${moduleForm.id}`, payload);
        toast.success('MÃ³dulo actualizado.');
      } else {
        await api.post('/api/admin/modules', payload);
        toast.success('MÃ³dulo creado.');
      }
      setModuleForm(null);
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const saveAddon = async () => {
    if (!addonForm) return;
    setSaving(true);
    try {
      const payload = {
        key: addonForm.key.trim(),
        name: addonForm.name.trim(),
        description: addonForm.description.trim() || null,
        metric: addonForm.metric,
        unitAmount: Number(addonForm.unitAmount) || 0,
        unitLabel: addonForm.unitLabel.trim(),
        priceMonthlyCents: parseMoneyToCents(addonForm.priceMonthly),
        priceYearlyCents: parseMoneyToCents(addonForm.priceYearly),
        isActive: addonForm.isActive,
        sortOrder: Number(addonForm.sortOrder) || 0,
        plans: Object.entries(addonForm.plans)
          .map(([planKey, value]) => ({ planKey, maxQuantity: Number(value) || 0 }))
          .filter((item) => item.maxQuantity > 0),
      };
      if (addonForm.id) {
        await api.patch(`/api/admin/addons/${addonForm.id}`, payload);
        toast.success('Complemento actualizado.');
      } else {
        await api.post('/api/admin/addons', payload);
        toast.success('Complemento creado.');
      }
      setAddonForm(null);
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const modules = query.data?.modules ?? [];
  const addons = query.data?.addons ?? [];
  const modulesPage = usePagination(modules);
  const addonsPage = usePagination(addons);

  if (query.isLoading) return <LoadingBlock label="Cargando catÃ¡logoâ€¦" />;
  if (query.isError) {
    return (
      <div className="alert alert-danger">
        <span>{errorMessage(query.error)}</span>
      </div>
    );
  }

  const toggleInArray = (values: string[], value: string) =>
    values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

  return (
    <>
      <PageHeader
        icon={<Boxes size={16} />}
        title="CatÃ¡logo comercial"
        description="MÃ³dulos funcionales y complementos de capacidad. Los precios del plan se editan en Planes."
      />

      <section className="card" style={{ marginBottom: 'var(--space-4)' }}>
        <div className="card-header">
          <div>
            <div className="card-title">MÃ³dulos funcionales</div>
            <div className="card-subtitle">Lo que el negocio puede contratar ademÃ¡s del plan base.</div>
          </div>
          <Button size="sm" variant="secondary" onClick={openNewModule}>
            <Plus size={14} /> Nuevo mÃ³dulo
          </Button>
        </div>

        <div className="table-wrap" style={{ border: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>MÃ³dulo</th>
                <th>Clave</th>
                <th>Mensual</th>
                <th>Anual</th>
                <th>Incluido en</th>
                <th>Depende de</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {modulesPage.pageItems.map((module) => (
                <tr key={module.id}>
                  <td className="cell-strong">
                    {module.name}
                    {module.isCore && <span className="badge badge-accent" style={{ marginLeft: 6 }}>NÃºcleo</span>}
                  </td>
                  <td className="mono">{module.key}</td>
                  <td className="numeric">{money(module.priceMonthlyCents, 'USD')}</td>
                  <td className="numeric">{money(module.priceYearlyCents, 'USD')}</td>
                  <td>
                    {module.planKeys.length === 0
                      ? 'â€”'
                      : module.planKeys.map((key) => planName[key] ?? key).join(', ')}
                  </td>
                  <td>{module.dependencyKeys.length === 0 ? 'â€”' : module.dependencyKeys.join(', ')}</td>
                  <td>
                    <span className={`badge ${module.isActive ? 'badge-success' : 'badge-neutral'}`}>
                      {module.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="cell-actions">
                    <Button size="sm" variant="ghost" onClick={() => openEditModule(module)}>
                      Editar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={modulesPage.page}
            totalPages={modulesPage.totalPages}
            total={modulesPage.total}
            pageSize={modulesPage.pageSize}
            onPageChange={modulesPage.setPage}
            onPageSizeChange={modulesPage.setPageSize}
            itemLabel="mÃ³dulos"
          />
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <div className="card-title">Complementos de capacidad</div>
            <div className="card-subtitle">AmplÃ­an un lÃ­mite sin cambiar de plan.</div>
          </div>
          <Button size="sm" variant="secondary" onClick={openNewAddon}>
            <Plus size={14} /> Nuevo complemento
          </Button>
        </div>

        <div className="table-wrap" style={{ border: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th>Complemento</th>
                <th>LÃ­mite</th>
                <th>Mensual</th>
                <th>Anual</th>
                <th>Planes (mÃ¡x.)</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {addonsPage.pageItems.map((addon) => (
                <tr key={addon.id}>
                  <td className="cell-strong">{addon.name}</td>
                  <td>
                    {planMetricLabel(addon.metric)} Â· +{addon.unitAmount} {addon.unitLabel}
                  </td>
                  <td className="numeric">{money(addon.priceMonthlyCents, 'USD')}</td>
                  <td className="numeric">{money(addon.priceYearlyCents, 'USD')}</td>
                  <td>
                    {addon.plans.length === 0
                      ? 'â€”'
                      : addon.plans.map((item) => `${planName[item.planKey] ?? item.planKey} (${item.maxQuantity})`).join(', ')}
                  </td>
                  <td>
                    <span className={`badge ${addon.isActive ? 'badge-success' : 'badge-neutral'}`}>
                      {addon.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="cell-actions">
                    <Button size="sm" variant="ghost" onClick={() => openEditAddon(addon)}>
                      Editar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination
            page={addonsPage.page}
            totalPages={addonsPage.totalPages}
            total={addonsPage.total}
            pageSize={addonsPage.pageSize}
            onPageChange={addonsPage.setPage}
            onPageSizeChange={addonsPage.setPageSize}
            itemLabel="complementos"
          />
        </div>
      </section>

      <Modal
        open={Boolean(moduleForm)}
        onClose={() => setModuleForm(null)}
        title={moduleForm?.id ? 'Editar mÃ³dulo' : 'Nuevo mÃ³dulo'}
        subtitle="Precio y disponibilidad por plan"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModuleForm(null)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={saving} onClick={saveModule}>
              Guardar
            </Button>
          </>
        }
      >
        {moduleForm && (
          <div className="stack" style={{ gap: 'var(--space-4)' }}>
            <div className="field-grid">
              <Input
                label="Clave"
                value={moduleForm.key}
                onChange={(event) => setModuleForm({ ...moduleForm, key: event.target.value })}
                hint="minÃºsculas, nÃºmeros y guion bajo"
              />
              <Input
                label="Nombre"
                value={moduleForm.name}
                onChange={(event) => setModuleForm({ ...moduleForm, name: event.target.value })}
              />
            </div>
            <Textarea
              label="DescripciÃ³n"
              value={moduleForm.description}
              maxLength={240}
              onChange={(event) => setModuleForm({ ...moduleForm, description: event.target.value })}
            />
            <div className="field-grid">
              <Input
                label="Precio mensual (USD)"
                value={moduleForm.priceMonthly}
                onChange={(event) => setModuleForm({ ...moduleForm, priceMonthly: event.target.value })}
              />
              <Input
                label="Precio anual (USD)"
                value={moduleForm.priceYearly}
                onChange={(event) => setModuleForm({ ...moduleForm, priceYearly: event.target.value })}
              />
              <Input
                label="Orden"
                value={moduleForm.sortOrder}
                onChange={(event) => setModuleForm({ ...moduleForm, sortOrder: event.target.value })}
              />
            </div>
            <Textarea
              label="Funcionalidades (una por lÃ­nea)"
              value={moduleForm.features}
              onChange={(event) => setModuleForm({ ...moduleForm, features: event.target.value })}
            />
            <div>
              <div className="field-label">Incluido en los planes</div>
              <div className="row" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
                {plans.map((plan) => (
                  <Checkbox
                    key={plan.key}
                    label={plan.name}
                    checked={moduleForm.planKeys.includes(plan.key)}
                    onChange={() =>
                      setModuleForm({ ...moduleForm, planKeys: toggleInArray(moduleForm.planKeys, plan.key) })
                    }
                  />
                ))}
              </div>
            </div>
            <div>
              <div className="field-label">Depende de</div>
              <div className="row" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
                {modules
                  .filter((module) => module.key !== moduleForm.key)
                  .map((module) => (
                    <Checkbox
                      key={module.id}
                      label={module.name}
                      checked={moduleForm.dependencyKeys.includes(module.key)}
                      onChange={() =>
                        setModuleForm({
                          ...moduleForm,
                          dependencyKeys: toggleInArray(moduleForm.dependencyKeys, module.key),
                        })
                      }
                    />
                  ))}
              </div>
            </div>
            <div className="row" style={{ gap: '1.25rem', flexWrap: 'wrap' }}>
              <Checkbox
                label="MÃ³dulo nÃºcleo (obligatorio)"
                checked={moduleForm.isCore}
                onChange={() => setModuleForm({ ...moduleForm, isCore: !moduleForm.isCore })}
              />
              <Checkbox
                label="Activo"
                checked={moduleForm.isActive}
                onChange={() => setModuleForm({ ...moduleForm, isActive: !moduleForm.isActive })}
              />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(addonForm)}
        onClose={() => setAddonForm(null)}
        title={addonForm?.id ? 'Editar complemento' : 'Nuevo complemento'}
        subtitle="Capacidad adicional y compatibilidad por plan"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddonForm(null)}>
              Cancelar
            </Button>
            <Button variant="primary" loading={saving} onClick={saveAddon}>
              Guardar
            </Button>
          </>
        }
      >
        {addonForm && (
          <div className="stack" style={{ gap: 'var(--space-4)' }}>
            <div className="field-grid">
              <Input
                label="Clave"
                value={addonForm.key}
                onChange={(event) => setAddonForm({ ...addonForm, key: event.target.value })}
              />
              <Input
                label="Nombre"
                value={addonForm.name}
                onChange={(event) => setAddonForm({ ...addonForm, name: event.target.value })}
              />
            </div>
            <Textarea
              label="DescripciÃ³n"
              value={addonForm.description}
              maxLength={240}
              onChange={(event) => setAddonForm({ ...addonForm, description: event.target.value })}
            />
            <div className="field-grid">
              <Select
                label="LÃ­mite que amplÃ­a"
                value={addonForm.metric}
                options={METRICS}
                onChange={(event) => setAddonForm({ ...addonForm, metric: event.target.value })}
              />
              <Input
                label="Cantidad por unidad"
                value={addonForm.unitAmount}
                onChange={(event) => setAddonForm({ ...addonForm, unitAmount: event.target.value })}
              />
              <Input
                label="Unidad"
                value={addonForm.unitLabel}
                onChange={(event) => setAddonForm({ ...addonForm, unitLabel: event.target.value })}
              />
            </div>
            <div className="field-grid">
              <Input
                label="Precio mensual (USD)"
                value={addonForm.priceMonthly}
                onChange={(event) => setAddonForm({ ...addonForm, priceMonthly: event.target.value })}
              />
              <Input
                label="Precio anual (USD)"
                value={addonForm.priceYearly}
                onChange={(event) => setAddonForm({ ...addonForm, priceYearly: event.target.value })}
              />
              <Input
                label="Orden"
                value={addonForm.sortOrder}
                onChange={(event) => setAddonForm({ ...addonForm, sortOrder: event.target.value })}
              />
            </div>
            <div>
              <div className="field-label">MÃ¡ximo por plan (0 = no disponible)</div>
              <div className="field-grid">
                {plans.map((plan) => (
                  <Input
                    key={plan.key}
                    label={plan.name}
                    value={addonForm.plans[plan.key] ?? '0'}
                    onChange={(event) =>
                      setAddonForm({
                        ...addonForm,
                        plans: { ...addonForm.plans, [plan.key]: event.target.value },
                      })
                    }
                  />
                ))}
              </div>
            </div>
            <Checkbox
              label="Activo"
              checked={addonForm.isActive}
              onChange={() => setAddonForm({ ...addonForm, isActive: !addonForm.isActive })}
            />
          </div>
        )}
      </Modal>
    </>
  );
}
