import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Pagination, Spinner } from 'react-bootstrap';
import api, { getErrorMessage } from '../api';

/**
 * Daftar dari endpoint berhalaman. Nomor halaman disimpan di URL (`page`) supaya tombol Back
 * dan tautan tetap benar, jadi hanya boleh ada satu PagedList di layar.
 * `children(items, setItems)` menggambar halaman yang tidak kosong; `setItems` menerima fungsi.
 * `loading` mengganti spinner, misalnya dengan kerangka seukuran isinya.
 */
const PagedList = ({ url, params, limit, errorText, empty, loading, children }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const pageParam = Number(searchParams.get('page'));
  const page = Number.isSafeInteger(pageParam) && pageParam > 0 ? pageParam : 1;
  const query = JSON.stringify(params); // objeknya baru tiap render, isinya belum tentu

  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const goTo = (target, options) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('page');
      next.append('page', target);
      return next;
    }, options);

  useEffect(() => {
    let ignore = false; // abaikan jawaban lama bila halaman atau filter sudah berganti
    setData(null); // jangan tampilkan item lama di bawah nomor halaman baru
    setError('');
    api
      // indexes: null → trait=a&trait=b, bukan trait[]=a
      .get(url, { params: { ...JSON.parse(query), page, limit }, paramsSerializer: { indexes: null } })
      .then((res) => {
        if (ignore) return;
        const lastPage = Math.max(res.data.totalPages, 1);
        if (page > lastPage) goTo(lastPage, { replace: true });
        else setData(res.data);
      })
      .catch((err) => !ignore && setError(getErrorMessage(err, errorText)));
    return () => {
      ignore = true;
    };
    // goTo berganti setiap render; sengaja tidak dijadikan dependency
  }, [url, query, page, limit]);

  if (error) return <Alert variant="danger">{error}</Alert>;

  if (!data) {
    return (
      loading ?? (
        <div className="text-center">
          <Spinner animation="border" role="status">
            <span className="visually-hidden">Loading…</span>
          </Spinner>
        </div>
      )
    );
  }

  // prev null bila halaman lain sedang dimuat
  const setItems = (update) => setData((prev) => prev && { ...prev, items: update(prev.items) });

  return (
    <>
      {data.items.length === 0 ? <Alert variant="info">{empty}</Alert> : children(data.items, setItems)}
      {data.totalPages > 1 && (
        <Pagination className="mt-4 justify-content-center">
          <Pagination.Prev disabled={page <= 1} onClick={() => goTo(page - 1)} />
          <Pagination.Item active>
            {page} / {data.totalPages}
          </Pagination.Item>
          <Pagination.Next disabled={page >= data.totalPages} onClick={() => goTo(page + 1)} />
        </Pagination>
      )}
    </>
  );
};

export default PagedList;
