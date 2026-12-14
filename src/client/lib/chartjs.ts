/**
 * Carga Chart.js desde CDN (versión fija + SRI) solo cuando una vista lo
 * necesita. Así el sitio público no paga el peso de la librería.
 */
const CHART_JS_URL = 'https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js';
const CHART_JS_INTEGRITY = 'sha384-vsrfeLOOY6KuIYKDlmVH5UiBmgIdB1oEf7p01YgWHuqmOHfZr374+odEv96n9tNC';

export interface ChartDataset {
  label?: string;
  data: number[];
  backgroundColor?: string | string[];
  borderColor?: string | string[];
  borderWidth?: number;
  borderRadius?: number;
  maxBarThickness?: number;
  hoverOffset?: number;
}

export interface ChartConfiguration {
  type: 'bar' | 'pie' | 'doughnut';
  data: { labels: string[]; datasets: ChartDataset[] };
  options?: Record<string, unknown>;
  plugins?: ChartPlugin[];
}

export type ChartConstructor = new (canvas: HTMLCanvasElement, config: ChartConfiguration) => ChartInstance;

export interface ChartElementPosition {
  x: number;
  y: number;
  base?: number;
  startAngle?: number;
  endAngle?: number;
  innerRadius?: number;
  outerRadius?: number;
}

export interface ChartInstance {
  destroy(): void;
  ctx?: CanvasRenderingContext2D;
  chartArea?: { top: number };
  getDatasetMeta?(index: number): { data: ChartElementPosition[] };
}

export interface ChartPlugin {
  id: string;
  afterDatasetsDraw?(chart: ChartInstance): void;
}

export interface TooltipItem {
  dataIndex: number;
}

export interface TooltipContext {
  label?: string;
  dataset: { label?: string };
  raw: unknown;
  dataIndex?: number;
}

export interface ClickElement {
  index: number;
}

declare global {
  interface Window {
    Chart?: ChartConstructor;
  }
}

let loader: Promise<ChartConstructor> | null = null;

export function loadChartJs(): Promise<ChartConstructor> {
  if (window.Chart) return Promise.resolve(window.Chart);

  if (!loader) {
    loader = new Promise<ChartConstructor>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = CHART_JS_URL;
      script.integrity = CHART_JS_INTEGRITY;
      script.crossOrigin = 'anonymous';
      script.async = true;
      script.dataset.chartJs = 'true';
      script.addEventListener('load', () => {
        if (window.Chart) resolve(window.Chart);
        else reject(new Error('Chart.js no se cargó correctamente'));
      });
      script.addEventListener('error', () => reject(new Error('No se pudo descargar Chart.js')));
      document.head.append(script);
    });

    // Si falla la red, permite reintentar en el siguiente montaje.
    loader.catch(() => {
      loader = null;
    });
  }

  return loader;
}

export interface ChartPalette {
  accent: string;
  muted: string;
  danger: string;
  text: string;
  textFaint: string;
  border: string;
  surface: string;
  font: string;
}

export function chartPalette(): ChartPalette {
  const styles = getComputedStyle(document.documentElement);
  const value = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;

  return {
    accent: value('--accent', '#35d6a0'),
    muted: `rgba(${value('--ink-rgb', '240, 244, 242')}, 0.25)`,
    danger: value('--danger', '#e86a5f'),
    text: value('--text', '#f0f4f2'),
    textFaint: value('--text-faint', 'rgba(240, 244, 242, 0.6)'),
    border: value('--border', 'rgba(240, 244, 242, 0.08)'),
    surface: value('--surface-1', '#1b2725'),
    font: value('--font-sans', 'Manrope, system-ui, sans-serif'),
  };
}
