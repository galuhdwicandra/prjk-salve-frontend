import { useEffect, useState } from 'react';
import { IoModal } from '../../components/DataIoModals';
import { listAccountingAccounts } from '../../api/accounting';
import { getErrorMessage } from '../../api/client';
import DateRangePicker from '../../components/DateRangePicker';
import MultiSelect from '../../components/MultiSelect';
import type { AccountingAccount } from '../../types/accounting';
import { rangeFor } from '../../utils/date';
import { IconDownload } from '../users/icons';

type IoChooserProps = {
    mode: 'import' | 'export';
    onPickAccounts: () => void;
    onPickMutasi: () => void;
    onClose: () => void;
};

export function IoChooser({ mode, onPickAccounts, onPickMutasi, onClose }: IoChooserProps) {
    const label = mode === 'import' ? 'Import' : 'Export';

    return (
        <IoModal title={`${label} Data`} onClose={onClose}>
            <p className="mini" style={{ marginBottom: 14 }}>
                Pilih data yang ingin di-{label.toLowerCase()}.
            </p>

            <button type="button" className="txn-choice" onClick={onPickAccounts}>
                <b>Kas &amp; Bank</b>
                <span>Daftar akun kas &amp; bank</span>
            </button>

            {mode === 'export' ? (
                <button type="button" className="txn-choice" onClick={onPickMutasi}>
                    <b>Ekspor Mutasi</b>
                    <span>Mutasi transaksi per rekening (pilih rekening &amp; periode)</span>
                </button>
            ) : null}
        </IoModal>
    );
}

type ExportMutasiModalProps = {
    busy: boolean;
    onSubmit: (accounts: AccountingAccount[], from: string, to: string) => void;
    onClose: () => void;
};

export function ExportMutasiModal({ busy, onSubmit, onClose }: ExportMutasiModalProps) {
    const [defaultFrom, defaultTo] = rangeFor('month');

    const [accounts, setAccounts] = useState<AccountingAccount[]>([]);
    const [picked, setPicked] = useState<string[]>([]);
    const [from, setFrom] = useState(defaultFrom);
    const [to, setTo] = useState(defaultTo);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let alive = true;

        void (async () => {
            try {
                const res = await listAccountingAccounts({ is_cash_account: true, is_active: true, per_page: 200 });
                if (alive) setAccounts(Array.isArray(res.data) ? res.data : []);
            } catch (err) {
                if (alive) setError(getErrorMessage(err, 'Gagal memuat daftar rekening'));
            }
        })();

        return () => {
            alive = false;
        };
    }, []);

    const selected = picked.length ? accounts.filter((account) => picked.includes(account.id)) : accounts;

    return (
        <IoModal title="Ekspor Mutasi" onClose={onClose}>
            {error ? (
                <div role="alert" style={{ marginBottom: 12, color: 'var(--danger)', fontWeight: 700, fontSize: 13 }}>
                    {error}
                </div>
            ) : null}

            <div className="field">
                <label>
                    Pilih Rekening <span className="mini">(bisa lebih dari satu)</span>
                </label>

                <MultiSelect
                    options={accounts.map((account) => ({ id: account.id, label: account.name }))}
                    value={picked}
                    onChange={setPicked}
                    placeholder="cari & pilih rekening..."
                />
            </div>

            <div className="field">
                <label>Periode</label>
                <DateRangePicker
                    from={from}
                    to={to}
                    onChange={(nextFrom, nextTo) => {
                        setFrom(nextFrom);
                        setTo(nextTo);
                    }}
                />
            </div>

            <div className="mini" style={{ marginBottom: 14 }}>
                Tidak memilih rekening = semua rekening.
            </div>

            <button
                type="button"
                className="btn block"
                disabled={busy || selected.length === 0}
                onClick={() => onSubmit(selected, from, to)}
            >
                <IconDownload />
                <span>{busy ? 'Menyiapkan\u2026' : 'Ekspor Mutasi'}</span>
            </button>
        </IoModal>
    );
}
