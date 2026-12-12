import { Badge } from './Badge';
import { clientDisplayStatus } from '../../lib/status';

interface ClientStatusBadgeProps {
  status: string;
  stats?: { activeLoans?: number; totalLoans?: number };
  className?: string;
}

/** Badge del cliente con el estado deducido de sus préstamos. */
export function ClientStatusBadge({ status, stats, className }: ClientStatusBadgeProps) {
  const { label, tone } = clientDisplayStatus(status, stats);
  return (
    <Badge tone={tone} dot className={className} title={label}>
      {label}
    </Badge>
  );
}
