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
const Filters = () => {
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
  const { error: priceError } = parsePrices(min, max);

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
    <section aria-label="Filters" className="mb-4">
      <div className="d-flex flex-wrap gap-3 align-items-end mb-2">
        <Form
          role="search"
          className="flex-grow-1"
          onSubmit={(e) => {
            e.preventDefault();
            applySearch(text);
          }}
        >
          <Form.Group controlId="filter-q">
            <Form.Label>Search</Form.Label>
            <Form.Control type="search" maxLength={100} value={text} onChange={handleSearch} />
          </Form.Group>
        </Form>
        <Form onSubmit={handlePrices} className="d-flex gap-2 align-items-end">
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
        </Form>
      </div>
      {priceError && (
        <Alert variant="danger" id="filter-price-error" className="py-2">
          {priceError}
        </Alert>
      )}

      <Form.Check
        id="filter-listed"
        label="For sale only"
        checked={searchParams.get('listed') === 'true'}
        onChange={(e) => update({ listed: e.target.checked ? 'true' : '' })}
      />

      {traitsFailed && <p className="text-muted mb-0">Traits could not be loaded.</p>}
      {traits.map(({ trait_type: type, values }) => (
        <fieldset key={type} className="mt-2">
          <legend className="fs-6 mb-1">{type}</legend>
          {values.map(({ value, count }, i) => {
            const trait = `${type}:${value}`;
            const checked = selected.includes(trait);
            return (
              <Form.Check
                inline
                key={i}
                id={`filter-trait-${trait}-${i}`}
                label={`${value} (${count})`}
                checked={checked}
                disabled={!checked && selected.length >= MAX_TRAITS}
                onChange={() => update({ trait: checked ? selected.filter((t) => t !== trait) : [...selected, trait] })}
              />
            );
          })}
        </fieldset>
      ))}

      <Button variant="link" className="px-0" onClick={handleClear}>
        Clear filters
      </Button>
    </section>
  );
};

export default Filters;
