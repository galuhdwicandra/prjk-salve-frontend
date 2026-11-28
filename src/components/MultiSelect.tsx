import { useEffect, useRef, useState } from 'react';

export type MultiSelectOption = {
    id: string;
    label: string;
};

type MultiSelectProps = {
    options: MultiSelectOption[];
    value: string[];
    onChange: (value: string[]) => void;
    placeholder: string;
};

export default function MultiSelect({ options, value, onChange, placeholder }: MultiSelectProps) {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState('');
    const boxRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        function onDocClick(event: MouseEvent) {
            if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
        }

        document.addEventListener('click', onDocClick);
        return () => document.removeEventListener('click', onDocClick);
    }, []);

    const keyword = q.trim().toLowerCase();
    const filtered = keyword ? options.filter((option) => option.label.toLowerCase().includes(keyword)) : options;
    const picked = options.filter((option) => value.includes(option.id));

    function toggle(id: string) {
        onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
    }

    return (
        <div className={open ? 'ss ms open' : 'ss ms'} ref={boxRef}>
            <div
                className="ss-display"
                role="button"
                tabIndex={0}
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => setOpen((prev) => !prev)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpen((prev) => !prev);
                    }
                }}
            >
                <span className="ms-chips">
                    {picked.length === 0 ? (
                        <span className="ss-label ph">{placeholder}</span>
                    ) : (
                        picked.map((option) => (
                            <span key={option.id} className="ms-chip">
                                {option.label}
                                <button
                                    type="button"
                                    aria-label={`Hapus ${option.label}`}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        toggle(option.id);
                                    }}
                                >
                                    {'\u00D7'}
                                </button>
                            </span>
                        ))
                    )}
                </span>
                <span className="ss-caret" />
            </div>

            <div className="ss-pop">
                <input
                    type="text"
                    className="ss-search"
                    value={q}
                    placeholder="Cari..."
                    autoComplete="off"
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setQ(e.target.value)}
                />

                <div className="ss-list" role="listbox" aria-multiselectable="true">
                    {filtered.length === 0 ? (
                        <div className="ss-empty">Tidak ada hasil</div>
                    ) : (
                        filtered.map((option) => {
                            const on = value.includes(option.id);

                            return (
                                <div
                                    key={option.id}
                                    role="option"
                                    aria-selected={on}
                                    className={on ? 'ss-opt sel' : 'ss-opt'}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        toggle(option.id);
                                    }}
                                >
                                    <span className="msck">{on ? '\u2713' : ''}</span> {option.label}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </div>
    );
}