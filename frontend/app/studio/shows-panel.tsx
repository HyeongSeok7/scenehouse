'use client';

import Image from 'next/image';
import { useState, type FormEvent } from 'react';
import { CalendarPlus, PencilLine, Plus, Search } from 'lucide-react';
import { artworkOptions, errorMessage, genres, showTime, studioWrite, wonFormat, type SessionStatus, type Show, type ShowDraft, type ShowSession } from './studio-api';
import { Dialog, Empty, Loading, Notice, Panel, ResourceFailure, Status, sessionLabels, useStudioResource } from './studio-ui';
import css from './studio.module.css';

type Editor = { kind: 'show'; show?: Show } | { kind: 'session'; show: Show } | { kind: 'status'; session: ShowSession };
type EditorProps = { csrfToken: string; close: () => void; saved: (message: string, show?: Show) => void };
const states: SessionStatus[] = ['OPEN', 'CLOSED', 'CANCELLED'];

export function ShowsPanel({ csrfToken, revision, changed }: { csrfToken: string; revision: number; changed: () => void }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<number>();
  const [editor, setEditor] = useState<Editor>();
  const [feedback, setFeedback] = useState('');
  const listing = useStudioResource<Show[]>(`/shows${query ? `?${new URLSearchParams({ q: query })}` : ''}`, revision);
  const selectedShow = listing.data?.find(({ id }) => id === selection) ?? listing.data?.[0];

  function searchShows(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = search.trim();
    if (next === query) listing.retry();
    else setQuery(next);
  }

  function saved(message: string, show?: Show) {
    setEditor(undefined);
    setFeedback(message);
    if (show) {
      setSelection(show.id);
      setSearch(show.title);
      setQuery(show.title);
    }
    changed();
  }

  const editorProps = { csrfToken, close: () => setEditor(undefined), saved };

  return (
    <>
      {feedback && <Notice text={feedback} />}
      <div className={css.showColumns}>
        <Panel title="공연 목록" action={<button type="button" className={css.primary} onClick={() => setEditor({ kind: 'show' })}><Plus size={16} aria-hidden="true" />공연 등록</button>}>
          <form className={css.toolbar} onSubmit={searchShows}>
            <label className={css.field}>공연 검색
              <span className={css.searchField}><Search size={17} aria-hidden="true" /><input type="search" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder="공연 제목 또는 소개" /></span>
            </label>
            <button type="submit" className={css.secondary}>검색</button>
            {query && <button type="button" className={css.secondary} onClick={() => { setSearch(''); setQuery(''); }}>전체 보기</button>}
          </form>
          {listing.error ? <ResourceFailure error={listing.error} retry={listing.retry} /> : listing.data ? (
            <>
              <p className={css.countLine} role="status">표시된 공연 {listing.data.length}편</p>
              {listing.data.length > 0 ? (
                <div className={css.selectableShows}>
                  {listing.data.map((show) => (
                    <button type="button" className={css.selectableShow} key={show.id} aria-pressed={show.id === selectedShow?.id} onClick={() => setSelection(show.id)}>
                      <span className={css.showThumbnail}><Image src={show.image} alt="" width={48} height={54} /></span>
                      <span className={css.showTitle}><strong>{show.title}</strong><span>{show.genre} · 회차 {show.sessions.length}개</span></span>
                    </button>
                  ))}
                </div>
              ) : <Empty>조건과 일치하는 공연이 없습니다.</Empty>}
            </>
          ) : <Loading />}
        </Panel>
        {selectedShow && (
          <div className={css.stack}>
            <Panel title={selectedShow.title} description={selectedShow.subtitle} action={<button type="button" className={css.smallButton} onClick={() => setEditor({ kind: 'show', show: selectedShow })}><PencilLine size={15} aria-hidden="true" />편집</button>}>
              <dl className={css.details}>
                <div><dt>장르</dt><dd>{selectedShow.genre}</dd></div>
                <div><dt>공연 시간</dt><dd>{selectedShow.durationMinutes}분</dd></div>
                <div><dt>관람 연령</dt><dd>{selectedShow.ageLabel}</dd></div>
                <div><dt>기본 가격</dt><dd>{wonFormat.format(selectedShow.price)}원</dd></div>
              </dl>
            </Panel>
            <Panel title="회차 일정" action={<button type="button" className={css.primary} onClick={() => setEditor({ kind: 'session', show: selectedShow })}><CalendarPlus size={16} aria-hidden="true" />회차 추가</button>}>
              {selectedShow.sessions.length > 0 ? (
                <div className={css.tableFrame} tabIndex={0} role="region" aria-label="선택한 공연의 회차 목록">
                  <table className={`${css.table} ${css.sessionsTable}`}>
                    <thead><tr><th scope="col">공연 시각</th><th scope="col">잔여 좌석</th><th scope="col">가격</th><th scope="col">상태</th><th scope="col">설정</th></tr></thead>
                    <tbody>{selectedShow.sessions.map((session) => (
                      <tr key={session.id}>
                        <td><time dateTime={session.startsAt}>{showTime(session.startsAt)}</time></td>
                        <td>{session.availableSeats} / {session.capacity}석</td>
                        <td>{wonFormat.format(session.price)}원</td>
                        <td><Status status={session.status} group="session" /></td>
                        <td>{session.status !== 'CANCELLED' && <button type="button" className={css.smallButton} onClick={() => setEditor({ kind: 'status', session })} aria-label={`${showTime(session.startsAt)} 회차 상태 변경`}>상태 변경</button>}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <Empty>등록된 회차가 없습니다. 회차를 추가하면 관객용 사이트에서 예매할 수 있습니다.</Empty>}
            </Panel>
          </div>
        )}
      </div>
      {editor?.kind === 'show' && <EditShow {...editorProps} show={editor.show} />}
      {editor?.kind === 'session' && <AddSession {...editorProps} show={editor.show} />}
      {editor?.kind === 'status' && <EditSessionStatus {...editorProps} session={editor.session} />}
    </>
  );
}

function useEditorRequest() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(work: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError('');
    try { await work(); }
    catch (issue) { setError(errorMessage(issue)); }
    finally { setPending(false); }
  }

  return { pending, error, submit };
}

function EditShow({ show, csrfToken, close, saved }: EditorProps & { show?: Show }) {
  const { pending, error, submit } = useEditorRequest();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const body: ShowDraft = {
      slug: show?.slug ?? String(data.get('slug')).trim(),
      title: String(data.get('title')).trim(),
      subtitle: String(data.get('subtitle')).trim(),
      genre: String(data.get('genre')) as ShowDraft['genre'],
      description: String(data.get('description')).trim(),
      ageLabel: String(data.get('ageLabel')).trim(),
      image: String(data.get('image')),
      durationMinutes: Number(data.get('durationMinutes')),
      price: Number(data.get('price')),
    };
    void submit(async () => {
      const updated = await studioWrite<Show>(`/operator/shows${show ? `/${show.id}` : ''}`, show ? 'PATCH' : 'POST', csrfToken, body);
      saved(show ? '공연 정보가 수정되었습니다.' : '공연을 등록했습니다. 예매를 열려면 회차를 추가해 주세요.', updated);
    });
  }

  return (
    <Dialog title={show ? '공연 정보 편집' : '공연 등록'} description="관객용 사이트에 표시되는 정보를 입력하세요." close={close} pending={pending}>
      <form className={css.formBody} onSubmit={save}>
        <div className={css.fields}>
          <label className={css.field}>공연 제목<input name="title" required maxLength={100} defaultValue={show?.title} /></label>
          <label className={css.field}>공연 주소<input name="slug" required readOnly={Boolean(show)} maxLength={72} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" autoCapitalize="none" autoCorrect="off" defaultValue={show?.slug} placeholder="your-show-name" /><small>영문 소문자, 숫자, 하이픈</small></label>
          <label className={`${css.field} ${css.wideField}`}>한 줄 소개<input name="subtitle" required maxLength={160} defaultValue={show?.subtitle} /></label>
          <label className={css.field}>장르<select name="genre" defaultValue={show?.genre ?? genres[0]}>{genres.map((genre) => <option key={genre}>{genre}</option>)}</select></label>
          <label className={css.field}>공연 이미지<select name="image" defaultValue={show?.image ?? artworkOptions[0][0]}>{artworkOptions.map(([path, label]) => <option key={path} value={path}>{label}</option>)}</select></label>
          <label className={css.field}>공연 시간 (분)<input name="durationMinutes" type="number" required min={10} max={300} step={1} defaultValue={show?.durationMinutes ?? 60} /></label>
          <label className={css.field}>관람 연령<input name="ageLabel" required maxLength={36} defaultValue={show?.ageLabel ?? '전체 관람가'} /></label>
          <label className={css.field}>기본 가격 (원)<input name="price" type="number" required min={0} max={1000000} step={1} defaultValue={show?.price ?? 25000} /></label>
          <label className={`${css.field} ${css.wideField}`}>상세 소개<textarea name="description" required maxLength={3000} defaultValue={show?.description} /></label>
        </div>
        {error && <Notice text={error} error />}
        <EditorButtons close={close} pending={pending} label={show ? '변경 저장' : '공연 등록'} />
      </form>
    </Dialog>
  );
}

function AddSession({ show, csrfToken, close, saved }: EditorProps & { show: Show }) {
  const { pending, error, submit } = useEditorRequest();
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const local = String(data.get('startsAt'));
    const startsAt = `${local}${local.length === 16 ? ':00' : ''}+09:00`;
    void submit(async () => {
      if (!Number.isFinite(Date.parse(startsAt)) || Date.parse(startsAt) <= Date.now()) throw new Error('현재 시각 이후의 공연 회차를 선택해 주세요.');
      await studioWrite<ShowSession>('/operator/sessions', 'POST', csrfToken, { showId: show.id, startsAt, price: Number(data.get('price')) });
      saved('회차를 추가하고 예매를 열었습니다.');
    });
  }

  return (
    <Dialog title="회차 추가" description={`${show.title}의 새 회차를 등록합니다. 날짜와 시각은 한국 표준시 기준입니다.`} close={close} pending={pending}>
      <form className={css.formBody} onSubmit={save}>
        <div className={css.fields}>
          <label className={css.field}>공연 날짜·시각<input type="datetime-local" name="startsAt" required /></label>
          <label className={css.field}>회차 가격 (원)<input type="number" name="price" required min={0} max={1000000} step={1} defaultValue={show.price} /></label>
        </div>
        {error && <Notice text={error} error />}
        <EditorButtons close={close} pending={pending} label="회차 추가" />
      </form>
    </Dialog>
  );
}

function EditSessionStatus({ session, csrfToken, close, saved }: EditorProps & { session: ShowSession }) {
  const { pending, error, submit } = useEditorRequest();
  const [status, setStatus] = useState(session.status);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === session.status) return;
    void submit(async () => {
      await studioWrite<ShowSession>(`/operator/sessions/${session.id}`, 'PATCH', csrfToken, { status });
      saved('회차 상태를 변경했습니다.');
    });
  }

  return (
    <Dialog title="회차 상태 변경" description={showTime(session.startsAt)} close={close} pending={pending}>
      <form className={css.formBody} onSubmit={save}>
        <label className={css.field}>예매 상태<select value={status} onChange={(event) => setStatus(event.target.value as SessionStatus)} disabled={pending}>
          {states.map((value) => <option key={value} value={value}>{sessionLabels[value]}</option>)}
        </select></label>
        {status === 'CANCELLED' && <Notice text="공연을 취소하면 이 회차의 확정 예약과 대기 신청도 취소됩니다. 취소한 회차는 다시 열 수 없습니다." error />}
        {status === 'CLOSED' && <p>신규 예매와 대기 좌석 배정을 멈춥니다. 기존 예약은 유지되며 판매를 다시 열 수 있습니다.</p>}
        {error && <Notice text={error} error />}
        <EditorButtons close={close} pending={pending} label={status === 'CANCELLED' ? '공연 취소 확정' : '상태 변경'} danger={status === 'CANCELLED'} disabled={status === session.status} />
      </form>
    </Dialog>
  );
}

function EditorButtons({ close, label, pending, danger = false, disabled = false }: { close: () => void; label: string; pending: boolean; danger?: boolean; disabled?: boolean }) {
  return <div className={css.dialogActions}>
    <button type="button" className={css.secondary} disabled={pending} onClick={close}>닫기</button>
    <button type="submit" className={danger ? css.danger : css.primary} disabled={pending || disabled}>{pending ? '처리 중…' : label}</button>
  </div>;
}
