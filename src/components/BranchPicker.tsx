import { ALL_BRANCHES, setActiveBranchId, useActiveBranchId, useBranchFilter } from '../store/useBranch';
import { useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../store/useAuth';

interface Props {
  className?: string;
}

export default function BranchPicker({ className = 'loc-badge' }: Props) {
  const user = useSyncExternalStore(useAuth.subscribe, () => useAuth.user);
  const branches = user?.branches ?? [];
  const { pathname } = useLocation();
  const activeId = useActiveBranchId();
  const filterId = useBranchFilter();
  const allowAll = branches.length > 1 && pathname === '/';
  const value = allowAll ? filterId || ALL_BRANCHES : activeId;

  if (branches.length === 0) return null;

  return (
    <div className={className}>
      <span className="lbl">Outlet</span>
      <select
        aria-label="Pilih outlet aktif"
        value={value}
        onChange={(e) => setActiveBranchId(e.target.value)}
      >
        {allowAll ? <option value={ALL_BRANCHES}>Semua Outlet</option> : null}
        {branches.map((b) => (
          <option key={b.id} value={b.id}>{`${b.code} — ${b.name}`}</option>
        ))}
      </select>
    </div>
  );
}
