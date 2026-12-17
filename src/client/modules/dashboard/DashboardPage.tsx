import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BadgeDollarSign,
  BarChart3,
  CalendarClock,
  CircleDollarSign,
  ListChecks,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { EmptyState, LoadingBlock } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { api, errorMessage } from '../../lib/api';
import { money, dateShort, dateLong, currencyLabel, plural } from '../../lib/format';
import { useLoanDetailModal } from '../loans/LoanDetailModal';
import { useClientDetailModal } from '../clients/ClientDetailModal';
import { useAuth } from '../../hooks/useAuth';
import type { DashboardMetrics } from '@shared/types';
import { MonthlyBarChart, PortfolioPieChart } from './DashboardCharts';

function sharePercent(value: number, total: number): string {
  if (total <= 0) return '0';
  return ((value / total) * 100).toLocaleString('es-NI', { maximumFractionDigits: 1 });
}

function monthLong(month: string): string {
  const label = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('es-NI', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function recoveryLabel(collected: number, disbursed: number): string {
  if (disbursed <= 0) return 'Sin colocación';
  const percent = Math.min((collected / disbursed) * 100, 100);
  return `${percent.toLocaleString('es-NI', { maximumFractionDigits: 1 })}%`;
}

function loanSummary(item: { dueLoans: number; paidLoans: number }) {
  const due = item.dueLoans;
  const paid = Math.min(item.paidLoans, due);
  const missing = Math.max(due - paid, 0);
  const percentText = (value: number) => `${value.toLocaleString('es-NI', { maximumFractionDigits: 1 })}%`;
  return {
    due,
    paid,
    missing,
    paidPercent: due > 0 ? percentText((paid / due) * 100) : '—',
    missingPercent: due > 0 ? percentText((missing / due) * 100) : '—',
  };
}

export function DashboardPage() {
  const { activeMembership } = useAuth();
  const { openLoanDetail } = useLoanDetailModal();
  const { openClientDetail } = useClientDetailModal();
  const currency = activeMembership?.currency ?? 'NIO';
  const [activeMonth, setActiveMonth] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardMetrics>('/api/reports/dashboard'),
  });

  // El panel muestra 10 filas fijas (rótulos «10 próximos» y «últimos 10 pagos»);
  // no sigue el tamaño de página global de las listas.
  const upcomingPage = usePagination(query.data?.upcoming ?? [], 10);
  const activityPage = usePagination(query.data?.recentActivity ?? [], 10);

  if (query.isLoading) return <LoadingBlock label="Calculando tu cartera…" />;
  if (query.isError) {
    return (
      <div className="alert alert-danger">
        <span>{errorMessage(query.error)}</span>
      </div>
    );
  }

  if (!query.data) return <LoadingBlock label="Calculando tu cartera…" />;

  const data = query.data;
  const totals = data.totals;
  const collectionProgress =
    totals.expectedTodayCents > 0 ? Math.min(100, Math.round((totals.collectedTodayCents / totals.expectedTodayCents) * 100)) : 0;
  const monthly = data.monthly.slice(-3);
  const monthlyTotals = monthly.reduce(
    (accumulator, item) => ({
      disbursed: accumulator.disbursed + item.disbursedCents,
      collected: accumulator.collected + item.collectedCents,
    }),
    { disbursed: 0, collected: 0 },
  );
  const selectedMonth = monthly.find((item) => item.month === activeMonth) ?? monthly[monthly.length - 1];
  const selectedLoans = selectedMonth ? loanSummary(selectedMonth) : null;

  const overdueCents = Math.min(totals.overdueAmountCents, totals.portfolioOutstandingCents);
  const currentCents = Math.max(0, totals.portfolioOutstandingCents - overdueCents);
  const portfolioTotal = currentCents + overdueCents;
  const pieSlices = [
    { key: 'current', label: 'Saldo vigente', value: currentCents, color: 'var(--accent)' },
    { key: 'overdue', label: 'Saldo en mora', value: overdueCents, color: 'var(--danger)' },
  ].filter((slice) => slice.value > 0);

  return (
    <>
      <div className="kpi-grid">
        <div className="kpi is-accent">
          <span className="kpi-label">Cartera pendiente</span>
          <span className="kpi-value">{money(totals.portfolioOutstandingCents, currency)}</span>
          <span className="kpi-meta">
            <Wallet size={13} />
            <span>
              {totals.activeLoans} {totals.activeLoans === 1 ? 'préstamo' : 'préstamos'}{' '}
              <span className="kpi-meta-success">{totals.activeLoans === 1 ? 'activo' : 'activos'}</span>
            </span>
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Capital colocado</span>
          <span className="kpi-value">{money(totals.capitalDisbursedCents, currency)}</span>
          <span className="kpi-meta">
            <TrendingUp size={13} color="var(--accent)" />
            Últimos 30 días
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Cobrado hoy</span>
          <span className="kpi-value">{money(totals.collectedTodayCents, currency)}</span>
          <span className="kpi-meta">
            <CircleDollarSign size={13} />
            Esperado: {money(totals.expectedTodayCents, currency)}
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Cartera vencida</span>
          <span className="kpi-value" style={{ color: totals.overdueAmountCents > 0 ? 'var(--danger)' : undefined }}>
            {money(totals.overdueAmountCents, currency)}
          </span>
          <span className="kpi-meta">
            <TrendingDown size={13} color={totals.overdueAmountCents > 0 ? 'var(--danger)' : 'var(--text-faint)'} />
            {plural(totals.overdueInstallments, 'cuota vencida', 'cuotas vencidas')}
          </span>
        </div>
      </div>

      <div className="dashboard-grid">
        <div className="dashboard-stack">
          <section className="card">
            <div className={monthly.length > 0 ? 'chart-with-panel' : undefined}>
              <div className="chart-main">
                <div className="card-header">
                  <div className="card-title">Colocación vs cobranza</div>
                </div>

                {monthly.length === 0 ? (
                  <EmptyState
                    icon={<BarChartFallback />}
                    title="Aún no hay historial"
                    description="Cuando registres préstamos y pagos verás aquí la evolución de tu cartera."
                  />
                ) : (
                  <MonthlyBarChart items={monthly} currency={currency} onSelectMonth={setActiveMonth} />
                )}
              </div>

              {monthly.length > 0 && (
                <aside className="chart-panel">
                  {selectedMonth && selectedLoans && (
                    <div className="chart-panel-block">
                      <strong className="chart-panel-title">{monthLong(selectedMonth.month)}</strong>
                      <div className="chart-panel-row">
                        <i className="legend-swatch" style={{ background: 'rgba(var(--ink-rgb), 0.2)' }} />
                        <span>Colocado</span>
                        <strong className="numeric">{money(selectedMonth.disbursedCents, currency)}</strong>
                      </div>
                      <div className="chart-panel-row">
                        <i className="legend-swatch" style={{ background: 'var(--accent)' }} />
                        <span>Cobrado</span>
                        <strong className="numeric">{money(selectedMonth.collectedCents, currency)}</strong>
                      </div>
                      <div className="chart-panel-row">
                        <span>Recuperado</span>
                        <strong className="numeric">
                          {recoveryLabel(selectedMonth.collectedCents, selectedMonth.disbursedCents)}
                        </strong>
                      </div>
                      <div className="chart-panel-row">
                        <span>Cobrados</span>
                        <strong className="numeric">
                          {selectedLoans.paid} de {selectedLoans.due} · {selectedLoans.paidPercent}
                        </strong>
                      </div>
                      <div className="chart-panel-row">
                        <span>Faltaron por cobrar</span>
                        <strong className="numeric">
                          {selectedLoans.missing} · {selectedLoans.missingPercent}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div className="chart-panel-block">
                    <span className="chart-panel-label chart-panel-label-strong">Totales del período</span>
                    <div className="chart-panel-row">
                      <span>Colocado</span>
                      <strong className="numeric">{money(monthlyTotals.disbursed, currency)}</strong>
                    </div>
                    <div className="chart-panel-row">
                      <span>Cobrado</span>
                      <strong className="numeric">{money(monthlyTotals.collected, currency)}</strong>
                    </div>
                    <div className="chart-panel-row">
                      <span>Recuperado</span>
                      <strong className="numeric">
                        {recoveryLabel(monthlyTotals.collected, monthlyTotals.disbursed)}
                      </strong>
                    </div>
                  </div>
                </aside>
              )}
            </div>
          </section>

          <section className="card card-table card-upcoming">
            <div className="card-header">
              <div className="card-title">
                Próximos vencimientos
                <span className="card-title-hint">10 próximos</span>
              </div>
              <Link to="/app/cuotas" className="link text-xs">
                Ver todas
              </Link>
            </div>

            {data.upcoming.length === 0 ? (
              <EmptyState
                icon={<CalendarClock size={20} />}
                title="Sin cuotas pendientes"
                description="No hay cuotas por vencer en este momento."
              />
            ) : (
              <div className="table-wrap dashboard-table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="col-client">Cliente</th>
                      <th className="col-date">Vence</th>
                      <th className="col-status">Estado</th>
                      <th className="col-amount">Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {upcomingPage.pageItems.map((item) => (
                      <tr
                        key={item.installmentId}
                        role="link"
                        tabIndex={0}
                        onClick={() => openLoanDetail(item.loanId)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            openLoanDetail(item.loanId);
                          }
                        }}
                      >
                        <td className="col-client">{item.clientName}</td>
                        <td className="col-date">{dateShort(item.dueDate)}</td>
                        <td className="col-status">
                          <span className={item.overdue ? 'status-text status-text-danger' : 'status-text'}>
                            {item.overdue ? 'Vencida' : 'Pendiente'}
                          </span>
                        </td>
                        <td className="col-amount numeric">{money(item.totalCents, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {upcomingPage.total > 0 && (
              <Pagination
                page={upcomingPage.page}
                totalPages={upcomingPage.totalPages}
                total={upcomingPage.total}
                pageSize={upcomingPage.pageSize}
                onPageChange={upcomingPage.setPage}
                onPageSizeChange={upcomingPage.setPageSize}
                itemLabel="vencimientos"
              />
            )}
          </section>

          <section className="card card-table card-payments">
            <div className="card-header">
              <div className="card-title">
                Pagos
                <span className="card-title-hint">últimos 10 pagos</span>
              </div>
              <Link to="/app/pagos" className="link text-xs">
                Ver todas
              </Link>
            </div>
            {data.recentActivity.length === 0 ? (
              <p className="field-hint">Aún no hay pagos registrados.</p>
            ) : (
              <div className="table-wrap dashboard-table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="col-activity">Cliente</th>
                      <th className="col-loan">Préstamo</th>
                      <th className="col-date">Fecha</th>
                      <th className="col-amount">Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activityPage.pageItems.map((item) => {
                      const clientId = item.clientId ?? null;
                      return (
                        <tr
                          key={item.id}
                          role={clientId ? 'link' : undefined}
                          tabIndex={clientId ? 0 : undefined}
                          onClick={clientId ? () => openClientDetail(clientId) : undefined}
                          onKeyDown={
                            clientId
                              ? (event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    openClientDetail(clientId);
                                  }
                                }
                              : undefined
                          }
                        >
                          <td className="col-activity">{item.clientName ?? '—'}</td>
                          <td className="col-loan">{item.title}</td>
                          <td className="col-date">{dateLong(item.createdAt, activeMembership?.timezone)}</td>
                          <td className="col-amount numeric">
                            {item.amountCents !== null ? money(item.amountCents, currency) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {activityPage.total > 0 && (
              <Pagination
                page={activityPage.page}
                totalPages={activityPage.totalPages}
                total={activityPage.total}
                pageSize={activityPage.pageSize}
                onPageChange={activityPage.setPage}
                onPageSizeChange={activityPage.setPageSize}
                itemLabel="pagos"
              />
            )}
          </section>
        </div>

        <div className="dashboard-stack">
          <section className="card">
            <div className="card-header">
              <div className="card-title">Cobranza de hoy</div>
            </div>
            <div className="stack" style={{ gap: '0.5rem' }}>
              <div className="row-between">
                <span className="text-muted text-sm">
                  {money(totals.collectedTodayCents, currency)} de {money(totals.expectedTodayCents, currency)}
                </span>
                <strong className="numeric text-sm">
                  {collectionProgress}%
                </strong>
              </div>
              <div className={`progress ${collectionProgress < 50 ? 'progress-warning' : ''}`}>
                <span style={{ width: `${collectionProgress}%` }} />
              </div>
              <p className="field-hint">
                {totals.expectedTodayCents === 0
                  ? 'Hoy no hay cuotas programadas.'
                  : collectionProgress >= 100
                    ? 'Cobro del día completado. Excelente.'
                    : 'Registra los pagos del día para mantener la cartera al día.'}
              </p>
            </div>
          </section>

          <section className="card card-portfolio">
            <div className="card-header">
              <div>
                <div className="card-title">Composición de la cartera</div>
                <div className="card-subtitle">Saldo pendiente por estado · {currencyLabel(currency)}</div>
              </div>
            </div>

            {portfolioTotal <= 0 ? (
              <p className="field-hint">No hay saldo pendiente registrado.</p>
            ) : (
              <div className="pie-chart">
                <PortfolioPieChart currentCents={currentCents} overdueCents={overdueCents} currency={currency} />

                <div className="pie-legend">
                  {pieSlices.map((slice) => (
                    <div key={slice.key} className="pie-legend-row">
                      <i className="legend-swatch" style={{ background: slice.color }} />
                      <div>
                        <strong className="numeric">{money(slice.value, currency)}</strong>
                        <small>
                          {slice.label} · {sharePercent(slice.value, portfolioTotal)}%
                        </small>
                      </div>
                    </div>
                  ))}
                  <div className="pie-total">
                    <span>Total cartera</span>
                    <strong className="numeric">{money(portfolioTotal, currency)}</strong>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div className="card-title">Resumen del negocio</div>
            </div>
            <div className="detail-meta">
              <div className="meta-row">
                <span>Clientes</span>
                <strong className="numeric">{totals.clients}</strong>
              </div>
              <div className="meta-row">
                <span>Préstamos liquidados (30 d)</span>
                <strong className="numeric">{totals.settledLoans}</strong>
              </div>
              <div className="meta-row">
                <span>Capital recuperado</span>
                <strong className="numeric">{money(totals.capitalRecoveredCents, currency)}</strong>
              </div>
              <div className="meta-row">
                <span>Cuotas vencidas</span>
                <strong className="numeric" style={{ color: totals.overdueInstallments ? 'var(--danger)' : undefined }}>
                  {totals.overdueInstallments}
                </strong>
              </div>
            </div>
          </section>

          <Link to="/app/reportes" className="card" style={{ display: 'block' }}>
            <div className="row-between">
              <div>
                <div className="card-title">Ver reportes completos</div>
                <div className="card-subtitle">Morosidad, aging y flujo de caja</div>
              </div>
              <BarChart3 size={18} color="var(--accent)" />
            </div>
          </Link>

          <Link to="/app/cobros" className="card" style={{ display: 'block' }}>
            <div className="row-between">
              <div>
                <div className="card-title">Agenda de cobros</div>
                <div className="card-subtitle">Gestiona vencidos y promesas de pago</div>
              </div>
              <ListChecks size={18} color="var(--accent)" />
            </div>
          </Link>

          <Link to="/app/clientes" className="card" style={{ display: 'block' }}>
            <div className="row-between">
              <div>
                <div className="card-title">Clientes</div>
                <div className="card-subtitle">Consulta y gestiona tu cartera de clientes</div>
              </div>
              <Users size={18} color="var(--accent)" />
            </div>
          </Link>

          <Link to="/app/prestamos" className="card" style={{ display: 'block' }}>
            <div className="row-between">
              <div>
                <div className="card-title">Préstamos</div>
                <div className="card-subtitle">Crea y da seguimiento a tus préstamos</div>
              </div>
              <Wallet size={18} color="var(--accent)" />
            </div>
          </Link>

          <Link to="/app/pagos" className="card" style={{ display: 'block' }}>
            <div className="row-between">
              <div>
                <div className="card-title">Pagos</div>
                <div className="card-subtitle">Registra y consulta los pagos recibidos</div>
              </div>
              <BadgeDollarSign size={18} color="var(--accent)" />
            </div>
          </Link>
        </div>
      </div>
    </>
  );
}

function BarChartFallback() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" strokeLinecap="round" />
    </svg>
  );
}
