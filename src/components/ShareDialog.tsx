'use client';

import { useEffect, useRef, useState } from 'react';
import { createSharePoster } from '@/lib/share-poster';

interface ShareArticle {
  id: string;
  titleEn: string;
  titleZh: string;
  summaryZh: string;
  featuredReason: string;
  source: { name: string; nameZh: string; tier: string };
  species: string;
  qualityScore: number;
  publishedAt: string;
}

type BusyAction = 'copy-image' | 'save' | 'system' | 'copy-link' | null;

function CloseIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>;
}

function CopyIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>;
}

function DownloadIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 20h14" /></svg>;
}

function SystemIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5" /></svg>;
}

function LinkIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 13.8 4-4M8.5 16.5l-1 1a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0M15.5 7.5l1-1a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0" /></svg>;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('海报生成失败'));
    }, 'image/png');
  });
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  if (!copied) throw new Error('复制失败');
}

export function ShareDialog({
  open,
  onClose,
  article,
  shareUrl,
}: {
  open: boolean;
  onClose: () => void;
  article: ShareArticle;
  shareUrl: string;
}) {
  const [posterBlob, setPosterBlob] = useState<Blob | null>(null);
  const [posterUrl, setPosterUrl] = useState('');
  const [posterError, setPosterError] = useState('');
  const [busy, setBusy] = useState<BusyAction>(null);
  const [notice, setNotice] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'),
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !shareUrl) return;
    let active = true;
    let objectUrl = '';

    createSharePoster(article, shareUrl)
      .then(canvasToBlob)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPosterBlob(blob);
        setPosterUrl(objectUrl);
      })
      .catch(() => {
        if (active) setPosterError('海报暂时无法生成，仍可使用系统分享或复制链接。');
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, article, shareUrl]);

  if (!open) return null;

  const runAction = async (action: Exclude<BusyAction, null>, task: () => Promise<string>) => {
    setBusy(action);
    setNotice('');
    try {
      setNotice(await task());
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice(error instanceof Error ? error.message : '操作未完成，请稍后重试。');
    } finally {
      setBusy(null);
    }
  };

  const copyPoster = () => runAction('copy-image', async () => {
    if (!posterBlob) throw new Error('海报尚未生成，请稍候。');
    if (!navigator.clipboard?.write || !('ClipboardItem' in window)) {
      throw new Error('当前浏览器不支持复制图片，请改用“保存海报”。');
    }
    const item = new ClipboardItem({ 'image/png': posterBlob });
    await navigator.clipboard.write([item]);
    return '海报已复制，可直接粘贴到其他对话框。';
  });

  const savePoster = () => runAction('save', async () => {
    if (!posterBlob) throw new Error('海报尚未生成，请稍候。');
    const url = URL.createObjectURL(posterBlob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `SmartStock-${article.id}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return '海报已保存为 PNG 图片。';
  });

  const systemShare = () => runAction('system', async () => {
    if (!navigator.share) throw new Error('当前浏览器不支持系统分享，请复制链接或保存海报。');
    const title = article.titleZh || article.titleEn;
    const text = article.summaryZh || title;
    if (posterBlob && navigator.canShare) {
      const file = new File([posterBlob], `SmartStock-${article.id}.png`, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title, text, url: shareUrl, files: [file] });
        return '已调起系统分享。';
      }
    }
    await navigator.share({ title, text, url: shareUrl });
    return '已调起系统分享。';
  });

  const copyLink = () => runAction('copy-link', async () => {
    await copyText(shareUrl);
    return '文章链接已复制。';
  });

  return (
    <div className="share-overlay" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-title" ref={dialogRef}>
        <button type="button" className="share-close" onClick={onClose} ref={closeRef} aria-label="关闭分享窗口"><CloseIcon /></button>
        <div className="share-preview" aria-live="polite">
          {posterUrl && <img src={posterUrl} alt="文章分享海报预览" />}
          {!posterUrl && !posterError && <div className="share-preview-loading">正在生成分享海报…</div>}
          {posterError && <div className="share-preview-error">{posterError}</div>}
        </div>
        <div className="share-content">
          <span className="share-kicker">SHARE THE INSIGHT</span>
          <h2 id="share-title">分享这篇文章</h2>
          <p className="share-description">生成一张简洁的文字海报，或直接把链接发给需要的人。</p>
          <div className="share-actions">
            <button type="button" className="share-action share-action-primary" onClick={copyPoster} disabled={!posterBlob || busy !== null}>
              <CopyIcon /><span><strong>{busy === 'copy-image' ? '正在复制…' : '复制海报'}</strong><small>粘贴到微信或其他对话框</small></span>
            </button>
            <button type="button" className="share-action" onClick={savePoster} disabled={!posterBlob || busy !== null}>
              <DownloadIcon /><span><strong>{busy === 'save' ? '正在保存…' : '保存海报'}</strong><small>下载高清 PNG 图片</small></span>
            </button>
            <button type="button" className="share-action" onClick={systemShare} disabled={busy !== null}>
              <SystemIcon /><span><strong>{busy === 'system' ? '正在调起…' : '系统分享'}</strong><small>发送到系统支持的应用</small></span>
            </button>
          </div>
          <div className="share-link-block">
            <span>文章链接</span>
            <p title={shareUrl}>{shareUrl}</p>
            <button type="button" onClick={copyLink} disabled={busy !== null}><LinkIcon />{busy === 'copy-link' ? '正在复制…' : '复制链接'}</button>
          </div>
          <p className="share-notice" role="status" aria-live="polite">{notice || '海报仅使用文字排版，不会加载外部正文图片。'}</p>
        </div>
      </div>
    </div>
  );
}
