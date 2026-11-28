import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/client';
import { bulkVoidOrders, deleteOrder, listOrders } from '../../api/orders';
import DateRangePicker from '../../components/DateRangePicker';
import { ExportJobModal } from '../../components/DataIoModals';
import Toast from '../../components/Toast';
import { useToast } from '../../hooks/useToast';
import { useAuth, useIsManager } from '../../store/useAuth';
import { fmtDate, rangeFor, todayLocalYMD } from '../../utils/date';
import type { Aoa, ExportJob } from '../../utils/export-table';
import { rp } from '../../utils/money';
import type { Order, PaginationMeta, PaymentStatus } from '../../types/orders';
import {
  IconDownload,
  IconKebab,
  IconSort,
  IconSortDown,
  IconSortUp,
  IconTrash,
} from '../users/icons';

type SortKey = 'date' | 'no' | 'customer' | 'status' | 'process' | 'total' | 'outstanding' | 'outlet';
type SortState = { key: SortKey; dir: 1 | -1 };

const PAGE_SIZES = [25, 50, 100];

const TERMINAL_STATUSES: Order['status'][] = ['DELIVERING', 'PICKED_UP', 'CANCELED'];

function canDelete(order: Order): boolean {
  return !TERMINAL_STATUSES.includes(order.status);
}

const STATUS_OPTIONS: { value: PaymentStatus | ''; label: string }[] = [
  { value: '', label: 'Semua' },
  { value: 'PAID', label: 'Lunas' },
  { value: 'DP', label: 'DP' },
  { value: 'PENDING', label: 'Belum Bayar' },
];

function statusChip(status: PaymentStatus | null | undefined): { label: string; cls: string } {
  if (status === 'PAID' || status === 'SETTLED') return { label: 'Lunas', cls: 'chip c-lunas' };
  if (status === 'DP') return { label: 'DP', cls: 'chip c-dp' };
  return { label: 'Belum Bayar', cls: 'chip c-belum' };
}

function processChip(destination: Order['processing_destination']): { label: string; cls: string } {
  if (destination === 'workshop') return { label: 'Workshop', cls: 'chip c-proses' };
  if (destination === 'vendor') return { label: 'Subcon', cls: 'chip c-proses' };
  return { label: 'Belum Disortir', cls: 'chip c-masuk' };
}

export default function OrdersIndex() {
  const user = useSyncExternalStore(useAuth.subscribe, () => useAuth.user);
  const navigate = useNavigate();
  const canVoid = useIsManager();
  const isSuperadmin = (user?.roles ?? []).includes('Superadmin');
  const columns = isSuperadmin ? 10 : 9;
  const branches = useMemo(() => user?.branches ?? [], [user]);
  const { toast, showSuccess, showError, hideToast } = useToast();

  const [rows, setRows] = useState<Order[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);

  const [q, setQ] = useState('');
  const [keyword, setKeyword] = useState('');
  const [range, setRange] = useState<[string, string]>(() => [...rangeFor('month')] as [string, string]);
  const [status, setStatus] = useState<PaymentStatus | ''>('');
  const [branchId, setBranchId] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const finishedToday = searchParams.get('finished') === 'today';
  const newToday = searchParams.get('masuk') === 'today';

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [sort, setSort] = useState<SortState>({ key: 'date', dir: -1 });
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kebabOpen, setKebabOpen] = useState(false);
  const [job, setJob] = useState<ExportJob | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voidTargets, setVoidTargets] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);

  const query = useMemo(
    () => ({
      q: keyword || undefined,
      payment_status: status || undefined,
      branch_id: branchId || undefined,
      date_from: finishedToday ? undefined : newToday ? todayLocalYMD() : range[0],
      date_to: finishedToday ? undefined : newToday ? todayLocalYMD() : range[1],
      finished_on: finishedToday ? todayLocalYMD() : undefined,
      sort_by: 'received_at' as const,
      sort_dir: sort.key === 'date' && sort.dir < 0 ? ('desc' as const) : ('asc' as const),
    }),
    [keyword, status, branchId, range, sort, finishedToday, newToday],
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await listOrders({ ...query, page, per_page: perPage });
      setRows(res.data ?? []);
      setMeta((res.meta as PaginationMeta) ?? null);
      setSelected([]);
    } catch (err) {
      setError(getErrorMessage(err, 'Gagal memuat receipt list'));
    } finally {
      setLoading(false);
    }
  }, [query, page, perPage]);

  useEffect(() => {
    setSlot(document.getElementById('pageActions'));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setKeyword(q.trim());
      setPage(1);
    }, 300);

    return () => window.clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    if (!kebabOpen) return;
    const close = () => setKebabOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [kebabOpen]);

  const outletCodes = useMemo(
    () => new Map(branches.map((branch) => [String(branch.id), branch.code])),
    [branches],
  );

  const sorted = useMemo(() => {
    if (sort.key === 'date') return rows;

    const value = (order: Order): string | number => {
      switch (sort.key) {
        case 'no':
          return order.invoice_no ?? order.number;
        case 'customer':
          return order.customer?.name ?? order.customer_name ?? '';
        case 'status':
          return statusChip(order.payment_status).label;
        case 'process':
          return processChip(order.processing_destination).label;
        case 'total':
          return Number(order.grand_total);
        case 'outstanding':
          return Number(order.due_amount);
        default:
          return outletCodes.get(String(order.branch_id)) ?? '';
      }
    };

    return [...rows].sort((a, b) => {
      const left = value(a);
      const right = value(b);
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * sort.dir;
      return String(left).localeCompare(String(right), 'id') * sort.dir;
    });
  }, [rows, sort, outletCodes]);

  const total = meta?.total ?? rows.length;
  const lastPage = meta?.last_page ?? 1;
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(page * perPage, total);
  const allChecked = sorted.length > 0 && sorted.every((order) => selected.includes(String(order.id)));

  const selectedRows = useMemo(
    () => sorted.filter((order) => selected.includes(String(order.id))),
    [sorted, selected],
  );

  function openBulkVoid() {
    const targets = selectedRows
      .filter((order) => order.status !== 'CANCELED')
      .map((order) => String(order.id));

    if (targets.length === 0) {
      showError('Tidak ada receipt terpilih yang dapat di-void.');
      return;
    }

    setVoidTargets(targets);
    setVoidReason('');
    setVoidOpen(true);
  }

  async function submitBulkVoid() {
    if (voidTargets.length === 0 || voidReason.trim().length < 5) return;

    setBusy(true);
    setError(null);

    try {
      const result = await bulkVoidOrders(voidTargets, voidReason.trim());
      const count = result.data?.voided_count ?? voidTargets.length;

      setVoidOpen(false);
      setVoidReason('');
      setVoidTargets([]);

      await refresh();
      showSuccess(`${count} receipt berhasil di-void.`);
    } catch (err) {
      showError(getErrorMessage(err, 'Gagal melakukan void receipt terpilih.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitDelete() {
    if (!deleteTarget) return;

    const label = deleteTarget.invoice_no ?? deleteTarget.number;
    setBusy(true);
    setError(null);

    try {
      await deleteOrder(String(deleteTarget.id));
      setDeleteTarget(null);
      await refresh();
      showSuccess(`Receipt ${label} berhasil dihapus.`);
    } catch (err) {
      showError(getErrorMessage(err, 'Gagal menghapus receipt.'));
    } finally {
      setBusy(false);
    }
  }

  function onSort(key: SortKey) {
    setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  }

  function sortIcon(key: SortKey) {
    const active = sort.key === key;
    return (
      <span className={active ? 'sort-ic on' : 'sort-ic'}>
        {active ? sort.dir > 0 ? <IconSortUp /> : <IconSortDown /> : <IconSort />}
      </span>
    );
  }

  async function onExport() {
    setError(null);

    try {
      const source = selected.length > 0
        ? sorted.filter((order) => selected.includes(String(order.id)))
        : (await listOrders({ ...query, page: 1, per_page: 500 })).data ?? [];

      const orderRows = (order: Order): Aoa => {
        const receipt = [
          order.received_at ?? '',
          order.invoice_no ?? order.number,
          order.customer?.name ?? order.customer_name ?? '',
          outletCodes.get(String(order.branch_id)) ?? '',
          statusChip(order.payment_status).label,
          processChip(order.processing_destination).label,
        ];

        const transaction = [
          Number(order.subtotal),
          Number(order.discount),
          Number(order.grand_total),
          Number(order.dp_amount),
          Number(order.paid_amount),
          Number(order.due_amount),
          order.latest_payment_method ?? '',
          order.paid_at ?? '',
        ];

        const items = order.items ?? [];

        if (items.length === 0) return [[...receipt, '', '', '', '', ...transaction]];

        return items.map((item) => [
          ...receipt,
          item.service?.name ?? item.service_id,
          Number(item.qty),
          Number(item.price),
          Number(item.total),
          ...transaction,
        ]);
      };

      setJob({
        filename: `receipt-list-${range[0]}-${range[1]}`,
        sheet: 'Receipt List',
        subtitle: `Periode ${fmtDate(range[0])} \u2013 ${fmtDate(range[1])}`,
        aoa: [
          [
            'Tanggal', 'No. Receipt', 'Pelanggan', 'Outlet', 'Status Bayar', 'Proses',
            'Produk', 'Qty', 'Harga Satuan', 'Subtotal Produk',
            'Subtotal Receipt', 'Diskon Receipt', 'Total Receipt', 'DP', 'Dibayar',
            'Outstanding', 'Metode Bayar', 'Tanggal Bayar',
          ],
          ...source.flatMap(orderRows),
        ],
      });
    } catch (err) {
      setError(getErrorMessage(err, 'Gagal mengekspor data.'));
    }
  }

  const pageActions = (
    <div className={kebabOpen ? 'kebab open' : 'kebab'}>
      <button
        type="button"
        className="kebab-btn"
        aria-label="Menu"
        aria-expanded={kebabOpen}
        onClick={(e) => {
          e.stopPropagation();
          setKebabOpen((prev) => !prev);
        }}
      >
        <IconKebab />
      </button>
      <div className="kebab-menu">
        <button
          type="button"
          className="kebab-item"
          onClick={() => {
            setKebabOpen(false);
            void onExport();
          }}
        >
          <span>{selected.length > 0 ? `Export ${selected.length} terpilih` : 'Export'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <Toast
        show={toast.open}
        kind={toast.kind}
        message={toast.message}
        onClose={hideToast}
      />
      {slot ? createPortal(pageActions, slot) : null}

      {job ? <ExportJobModal job={job} onClose={() => setJob(null)} onError={setError} /> : null}

      <div className="card">
        <div className="card-hd">
          <div className="card-title">
            <span>Receipt List</span>
            <span className="ct-note">semua struk order dari POS {'\u00b7'} order tanpa foto belum masuk Workshop</span>
          </div>
          <input
            className="hd-search"
            placeholder="no / pelanggan"
            aria-label="Cari nomor receipt atau pelanggan"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <div className="row" style={{ marginBottom: 14 }}>
          {finishedToday || newToday ? null : (
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Periode</label>
              <DateRangePicker
                from={range[0]}
                to={range[1]}
                onChange={(start, end) => {
                  setRange([start, end]);
                  setPage(1);
                }}
              />
            </div>
          )}

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="receipt_finished">Pengerjaan</label>
            <select
              id="receipt_finished"
              value={finishedToday ? 'finished' : newToday ? 'masuk' : ''}
              onChange={(e) => {
                setSearchParams(e.target.value ? { [e.target.value]: 'today' } : {});
                setPage(1);
              }}
            >
              <option value="">Semua</option>
              <option value="finished">Selesai hari ini</option>
              <option value="masuk">Masuk hari ini</option>
            </select>
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="receipt_status">Status</label>
            <select
              id="receipt_status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as PaymentStatus | '');
                setPage(1);
              }}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.label} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="receipt_outlet">Outlet</label>
            <select
              id="receipt_outlet"
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua outlet</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} {'\u2014'} {branch.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={selected.length ? 'bulkbar show' : 'bulkbar'}>
          <span className="bb-count">{selected.length} dipilih</span>

          <div className="toolbar">
            <button
              type="button"
              className="btn ghost sm"
              disabled={busy}
              onClick={() => void onExport()}
            >
              <IconDownload />
              Export terpilih
            </button>

            {canVoid ? (
              <button
                type="button"
                className="btn danger sm"
                disabled={busy}
                onClick={openBulkVoid}
              >
                <IconTrash />
                Void terpilih
              </button>
            ) : null}
          </div>

          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => setSelected([])}
          >
            bersihkan
          </button>
        </div>

        {error ? (
          <div role="alert" style={{ marginBottom: 12, color: 'var(--danger)', fontWeight: 700, fontSize: 13 }}>
            {error}
          </div>
        ) : null}

        <div className="tbl-wrap selectable-table">
          <table>
            <thead>
              <tr>
                <th className="dt-check">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    aria-label="Pilih semua receipt"
                    onChange={(e) => setSelected(e.target.checked ? sorted.map((order) => String(order.id)) : [])}
                  />
                </th>
                <th className="sortable" onClick={() => onSort('date')}>Tanggal{sortIcon('date')}</th>
                <th className="sortable" onClick={() => onSort('no')}>No. Receipt{sortIcon('no')}</th>
                <th className="sortable" onClick={() => onSort('customer')}>Pelanggan{sortIcon('customer')}</th>
                <th className="sortable" onClick={() => onSort('status')}>Status{sortIcon('status')}</th>
                <th className="sortable" onClick={() => onSort('process')}>Proses{sortIcon('process')}</th>
                <th className="sortable num" onClick={() => onSort('total')}>Total{sortIcon('total')}</th>
                <th className="sortable num" onClick={() => onSort('outstanding')}>Outstanding{sortIcon('outstanding')}</th>
                <th className="sortable" onClick={() => onSort('outlet')}>Outlet{sortIcon('outlet')}</th>
                {isSuperadmin ? <th>Aksi</th> : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={columns} className="empty">Memuat{'\u2026'}</td>
                </tr>
              ) : sorted.length === 0 ? (
                <tr>
                  <td colSpan={columns} className="empty">Tidak ada receipt pada periode ini.</td>
                </tr>
              ) : (
                sorted.map((order) => {
                  const badge = statusChip(order.payment_status);
                  const process = processChip(order.processing_destination);
                  const due = Number(order.due_amount);

                  return (
                    <tr key={order.id} className="rowc" onClick={() => navigate(`/orders/${order.id}`)}>
                      <td className="dt-check" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selected.includes(String(order.id))}
                          aria-label={`Pilih ${order.invoice_no ?? order.number}`}
                          onChange={(e) =>
                            setSelected((prev) =>
                              e.target.checked
                                ? [...prev, String(order.id)]
                                : prev.filter((id) => id !== String(order.id)),
                            )
                          }
                        />
                      </td>
                      <td data-label="Tanggal">{fmtDate(order.received_at)}</td>
                      <td data-label="No. Receipt">
                        <Link className="lnk" to={`/orders/${order.id}`} onClick={(e) => e.stopPropagation()}>
                          {order.invoice_no ?? order.number}
                        </Link>
                      </td>
                      <td data-label="Pelanggan">
                        {order.customer?.name ?? order.customer_name ?? '\u2014'}
                        {order.customer?.whatsapp ? (
                          <span className="mini"> {'\u00b7'} {'\u2026'}{order.customer.whatsapp.slice(-4)}</span>
                        ) : null}
                      </td>
                      <td data-label="Status">
                        <span className={badge.cls}>{badge.label}</span>
                      </td>
                      <td data-label="Proses">
                        <span className={process.cls}>{process.label}</span>
                      </td>
                      <td className="num" data-label="Total">{rp(Number(order.grand_total))}</td>
                      <td className="num" data-label="Outstanding">{due > 0 ? rp(due) : '\u2014'}</td>
                      <td data-label="Outlet">{outletCodes.get(String(order.branch_id)) ?? '\u2014'}</td>
                      {isSuperadmin ? (
                        <td data-label="Aksi" onClick={(e) => e.stopPropagation()}>
                          {canDelete(order) ? (
                            <button
                              type="button"
                              className="btn danger sm"
                              disabled={busy}
                              aria-label={`Hapus ${order.invoice_no ?? order.number}`}
                              onClick={() => setDeleteTarget(order)}
                            >
                              <IconTrash />
                            </button>
                          ) : '\u2014'}
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {total > 0 ? (
          <div className="dt-pager">
            <div className="dt-pager-size">
              Tampilkan{' '}
              <select
                value={perPage}
                aria-label="Jumlah receipt per halaman"
                onChange={(e) => {
                  setPerPage(Number(e.target.value));
                  setPage(1);
                }}
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>{' '}
              per halaman
            </div>
            <div className="dt-pager-nav">
              <span className="mini">{from}{'\u2013'}{to} dari {total}</span>
              <button
                type="button"
                className="pg-btn"
                aria-label="Halaman sebelumnya"
                disabled={page <= 1}
                onClick={() => setPage((prev) => prev - 1)}
              >
                {'\u2039'}
              </button>
              <span className="mini">{page}/{lastPage}</span>
              <button
                type="button"
                className="pg-btn"
                aria-label="Halaman berikutnya"
                disabled={page >= lastPage}
                onClick={() => setPage((prev) => prev + 1)}
              >
                {'\u203a'}
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {voidOpen ? (
        <div
          className="modal show"
          role="dialog"
          aria-modal="true"
          aria-label="Void receipt terpilih"
        >
          <div className="box">
            <div className="modal-head">
              <h3>Void {voidTargets.length} Receipt</h3>
              <button
                type="button"
                className="mclose"
                disabled={busy}
                aria-label="Tutup"
                onClick={() => setVoidOpen(false)}
              >
                {'\u2715'}
              </button>
            </div>

            <div className="mini" style={{ marginBottom: 12 }}>
              Seluruh pembayaran receipt terpilih akan dihapus, jurnal
              penjualannya di-void, dan status order menjadi CANCELED.
              Tindakan ini tidak dapat dibatalkan.
            </div>

            <div className="field">
              <label htmlFor="bulk_void_reason">Alasan Void</label>
              <textarea
                id="bulk_void_reason"
                value={voidReason}
                maxLength={200}
                disabled={busy}
                placeholder="Contoh: order dibatalkan pelanggan sebelum pengerjaan."
                onChange={(event) => setVoidReason(event.target.value)}
              />
            </div>

            <div className="modal-foot">
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() => setVoidOpen(false)}
              >
                Batal
              </button>

              <button
                type="button"
                className="btn danger"
                style={{ marginLeft: 'auto' }}
                disabled={busy || voidReason.trim().length < 5}
                onClick={() => void submitBulkVoid()}
              >
                {busy ? 'Memproses\u2026' : 'Konfirmasi Void'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {deleteTarget ? (
        <div
          className="modal show"
          role="dialog"
          aria-modal="true"
          aria-label="Hapus receipt"
        >
          <div className="box">
            <div className="modal-head">
              <h3>Hapus Receipt {deleteTarget.invoice_no ?? deleteTarget.number}</h3>
              <button
                type="button"
                className="mclose"
                disabled={busy}
                aria-label="Tutup"
                onClick={() => setDeleteTarget(null)}
              >
                {'\u2715'}
              </button>
            </div>

            <div className="mini" style={{ marginBottom: 12 }}>
              Receipt beserta item, foto, pembayaran, dan riwayatnya akan dihapus
              permanen. Mutasi kas pembayaran dihapus dan jurnalnya di-void.
              Tindakan ini tidak dapat dibatalkan.
            </div>

            <div className="modal-foot">
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </button>

              <button
                type="button"
                className="btn danger"
                style={{ marginLeft: 'auto' }}
                disabled={busy}
                onClick={() => void submitDelete()}
              >
                {busy ? 'Memproses\u2026' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
