import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Form } from 'react-bootstrap';
import api from '../api';
import { parseEth } from '../format';

const SEARCH_DELAY = 300;
const MAX_TRAITS = 10; // batas API
const MAX_WEI = 10n ** 27n; // harga tertinggi yang diterima backend
const FILTER_KEYS = ['q', 'trait', 'listed', 'minPrice', 'maxPrice'];

// Teks harga (ETH) ke wei. `error` terisi bila salah satunya tidak bisa dipakai.
const parsePrices = (minText, maxText) => {
  const [min, max] = [minText, maxText].map((text) => (text.trim() ? parseEth(text) : undefined));
  if ([min, max].some((wei) => wei === null || wei > MAX_WEI)) return { error: 'Enter a valid ETH amount, for example 0.5.' };
  if (min !== undefined && max !== undefined && min > max) {
    return { error: 'Min price must not be higher than max price.' };
  }
  return { min, max };
};

/** Filter di URL menjadi parameter GET /api/nfts, atau null bila harganya tidak valid. */
export const readFilters = (searchParams) => {
  const get = (key) => (searchParams.get(key) ?? '').trim();
  const { min, max, error } = parsePrices(get('minPrice'), get('maxPrice'));
  if (error) return null;
  const trait = searchParams.getAll('trait');
  return {
    ...(get('q') && { q: get('q') }),
    ...(trait.length && { trait }),
    ...(get('listed') === 'true' && { listed: 'true' }),
    ...(min !== undefined && { minPriceWei: String(min) }),
    ...(max !== undefined && { maxPriceWei: String(max) }),
  };
};

// Semua filter disimpan di URL; state lokal hanya untuk teks yang belum diterapkan.
// Kotak cari dan panel menjadi sel terpisah di grid .explore. `children` (urutan) berada di antaranya,
// supaya urutan Tab sama dengan tampilan. Di layar kecil panel dibuka lewat tombol Filters.
const Filters = ({ children }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const minPrice = searchParams.get('minPrice') ?? '';
  const maxPrice = searchParams.get('maxPrice') ?? '';
  const selected = searchParams.getAll('trait');

  const [text, setText] = useState(q);
  const [min, setMin] = useState(minPrice);
  const [max, setMax] = useState(maxPrice);
  const [traits, setTraits] = useState([]);
  const [traitsFailed, setTraitsFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const { error: priceError } = parsePrices(min, max);
  const showPanel = open || Boolean(priceError); // pesan harga tidak boleh tersembunyi
  const appliedCount = selected.length + ['listed', 'minPrice', 'maxPrice'].filter((key) => searchParams.get(key)).length;

  // Ganti filter selalu kembali ke halaman 1. Nilai: string atau array; kosong berarti dihapus.
  const update = (changes) => {
    const next = new URLSearchParams(searchParams);
    next.delete('page');
    Object.entries(changes).forEach(([key, value]) => {
      next.delete(key);
      [value].flat().forEach((v) => v && next.append(key, v));
    });
    setSearchParams(next);
  };

  const timer = useRef();
  const applied = useRef(q); // nilai q terakhir yang dikirim kotak cari ini
  const applySearch = (value) => {
    clearTimeout(timer.current);
    const trimmed = value.trim();
    if (trimmed === q) return;
    applied.current = trimmed;
    update({ q: trimmed });
  };
  const latestApply = useRef(applySearch); // timer harus memakai URL terbaru, bukan URL saat mengetik
  useEffect(() => {
    latestApply.current = applySearch;
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  // URL berubah dari luar (Back, tautan): isian ikut berubah
  useEffect(() => {
    if (q === applied.current) return;
    clearTimeout(timer.current);
    applied.current = q;
    setText(q);
  }, [q]);
  useEffect(() => {
    setMin(minPrice);
    setMax(maxPrice);
  }, [minPrice, maxPrice]);

  useEffect(() => {
    let ignore = false;
    api
      .get('/api/traits')
      .then((res) => !ignore && setTraits(res.data.items ?? []))
      .catch(() => !ignore && setTraitsFailed(true));
    return () => {
      ignore = true;
    };
  }, []);

  const handleSearch = (e) => {
    const { value } = e.target;
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => latestApply.current(value), SEARCH_DELAY);
  };

  const handlePrices = (e) => {
    e.preventDefault();
    if (!priceError) update({ minPrice: min.trim(), maxPrice: max.trim() });
  };

  const handleClear = () => {
    clearTimeout(timer.current);
    setText('');
    setMin('');
    setMax('');
    applied.current = '';
    update(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])));
  };

  return (
    <>
      <Form
        role="search"
        className="explore-search"
        onSubmit={(e) => {
          e.preventDefault();
          applySearch(text);
        }}
      >
        <Form.Group controlId="filter-q">
          <Form.Label visuallyHidden>Search</Form.Label>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="6" />
            <path d="m13 13 5 5" />
          </svg>
          <Form.Control
            type="search"
            maxLength={100}
            placeholder="Search NFTs"
            value={text}
            onChange={handleSearch}
          />
        </Form.Group>
      </Form>

      <Button
        variant="outline-secondary"
        className="explore-toggle"
        aria-expanded={showPanel}
        aria-controls="filter-panel"
        onClick={() => setOpen(!showPanel)}
      >
        Filters{appliedCount > 0 && ` (${appliedCount})`}
      </Button>
      {children && <div className="explore-sort">{children}</div>}

      <section id="filter-panel" aria-label="Filters" className={`explore-panel${showPanel ? ' is-open' : ''}`}>
        <div className="filter-group">
          <Form.Check
            type="switch"
            id="filter-listed"
            label="For sale only"
            checked={searchParams.get('listed') === 'true'}
            onChange={(e) => update({ listed: e.target.checked ? 'true' : '' })}
          />
        </div>

        <Form onSubmit={handlePrices} className="filter-group">
          <div className="filter-prices">
            {[
              ['filter-min', 'Min price (ETH)', min, setMin],
              ['filter-max', 'Max price (ETH)', max, setMax],
            ].map(([id, label, value, setValue]) => (
              <Form.Group controlId={id} key={id}>
                <Form.Label>{label}</Form.Label>
                <Form.Control
                  inputMode="decimal"
                  autoComplete="off"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  isInvalid={Boolean(priceError)}
                  aria-describedby={priceError && 'filter-price-error'}
                />
              </Form.Group>
            ))}
            <Button type="submit" variant="outline-primary">
              Apply
            </Button>
          </div>
          {priceError && (
            <Alert variant="danger" id="filter-price-error" className="py-2 mt-2 mb-0">
              {priceError}
            </Alert>
          )}
        </Form>

        {traitsFailed && <p className="text-muted">Traits could not be loaded.</p>}
        {traits.map(({ trait_type: type, values }) => (
          <fieldset key={type} className="filter-group">
            <legend>{type}</legend>
            <div className="filter-values">
              {values.map(({ value, count }, i) => {
                const trait = `${type}:${value}`;
                const checked = selected.includes(trait);
                return (
                  <Form.Check
                    key={i}
                    id={`filter-trait-${trait}-${i}`}
                    label={`${value} (${count})`}
                    checked={checked}
                    disabled={!checked && selected.length >= MAX_TRAITS}
                    onChange={() => update({ trait: checked ? selected.filter((t) => t !== trait) : [...selected, trait] })}
                  />
                );
              })}
            </div>
          </fieldset>
        ))}

        <Button variant="link" className="px-0" onClick={handleClear}>
          Clear filters
        </Button>
      </section>
    </>
  );
};

export default Filters;
