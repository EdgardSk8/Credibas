import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useNewLoanModal } from './NewLoanModal';

/**
 * Ruta historica /app/prestamos/nuevo: abre el modal de nuevo prestamo y
 * vuelve al listado, manteniendo compatibilidad con enlaces directos.
 */
export function NewLoanPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { openNewLoan } = useNewLoanModal();
  const preselected = searchParams.get('clientId') ?? undefined;

  useEffect(() => {
    openNewLoan(preselected);
    navigate('/app/prestamos', { replace: true });
  }, [openNewLoan, preselected, navigate]);

  return null;
}