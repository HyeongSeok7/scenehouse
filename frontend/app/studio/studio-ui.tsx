'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, Check, Inbox, Loader, X } from 'lucide-react';
import { errorMessage, studioRequest } from './studio-api';
import css from './studio.module.css';

export const bookingLabels = { CONFIRMED: '예약 확정', CHECKED_IN: '입장 완료', CANCELLED: '취소' } as const;
export const sessionLabels = { OPEN: '예매 중', CLOSED: '판매 중지', CANCELLED: '공연 취소' } as const;

const statusStyles: Record<string, string> = {
  CONFIRMED: css.positive, CHECKED_IN: css.positive, OPEN: css.positive,
  CLOSED: css.notice, CANCELLED: css.negative,
};

export function Status({ status, group }: { status: keyof typeof bookingLabels | keyof typeof sessionLabels; group: 'booking' | 'session' }) {
  const labels: Record<string, string> = group === 'booking' ? bookingLabels : sessionLabels;
  return <span className={`${css.status} ${statusStyles[status] ?? ''}`}>{labels[status] ?? status}</span>;
}

export function Panel({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className={css.panel} aria-labelledby={id}>
      <div className={css.panelTop}><div><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
      <div className={css.panelBody}>{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className={css.empty}><Inbox size={21} aria-hidden="true" />{children}</div>;
}

export function Loading({ label = '불러오는 중입니다.' }: { label?: string }) {
  return <div className={css.loading} role="status"><Loader size={17} aria-hidden="true" className={css.spinning} />{label}</div>;
}

export function Notice({ text, error = false }: { text: string; error?: boolean }) {
  const Icon = error ? AlertCircle : Check;
  return <div className={error ? css.failure : css.feedback} role={error ? 'alert' : 'status'}><Icon size={17} aria-hidden="true" />{text}</div>;
}

export function Dialog({ title, description, close, pending, children }: { title: string; description?: string; close: () => void; pending: boolean; children: ReactNode }) {
  const element = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = element.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  return (
    <dialog ref={element} className={css.dialog} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); if (!pending) close(); }}>
      <div className={css.dialogHead}>
        <div><h2 id={titleId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}</div>
        <button type="button" className={css.iconButton} aria-label="닫기" onClick={close} disabled={pending}><X size={19} aria-hidden="true" /></button>
      </div>
      {children}
    </dialog>
  );
}

type Resource<T> = { request: string; data: T; error?: never } | { request: string; data?: never; error: string };

export function useStudioResource<T>(path: string, revision = 0) {
  const request = `${revision}:${path}`;
  const [outcome, setOutcome] = useState<Resource<T> | null>(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    studioRequest<T>(path, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setOutcome({ request, data }); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setOutcome({ request, error: errorMessage(error) }); });
    return () => controller.abort();
  }, [attempt, path, request]);

  return {
    data: outcome?.request === request ? outcome.data : undefined,
    error: outcome?.request === request ? outcome.error : undefined,
    retry: () => { setOutcome(null); retry((value) => value + 1); },
  };
}

export function ResourceFailure({ error, retry }: { error: string; retry: () => void }) {
  return <div className={css.stack}><Notice text={error} error /><button type="button" className={css.secondary} onClick={retry}>다시 시도</button></div>;
}
