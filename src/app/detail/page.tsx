'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode, type SyntheticEvent } from 'react';
import { Sidebar } from '@/components/Sidebar';
import { ShareDialog } from '@/components/ShareDialog';
import { BASE_PATH } from '@/lib/config';
import { speciesNames } from '@/lib/utils';
import './detail.css';

function renderBoldText(text: string): ReactNode[] {
  return text.split(/(\*\*.*?\*\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

interface ItemDetail {
  id: string;
  titleEn: string;
  titleZh: string;
  summaryZh: string;
  featuredReason: string;
  url: string;
  source: { name: string; nameZh: string; tier: string; sourceType: string };
  species: string;
  category: string;
  subcategory: string;
  techTags: string;
  qualityScore: number;
  isFeatured: boolean;
  publishedAt: string;
  contentFull: string;
  translationZh: string;
  images: string[];
  author: string;
}

type ImgKind = 'decor' | 'small' | 'big';

interface ClassifiedImg {
  url: string;
  kind: ImgKind;
  ratio: number;
}

function isDecorByUrl(url: string): boolean {
  const value = url.toLowerCase();
  return /avatar|logo|icon|sprite|pixel|tracking|badge|button|emoji|blank|spacer|1x1|favicon|gravatar|the-signal|banner|header-|wordmark|brand/.test(value);
}

function classifyBySize(url: string, width: number, height: number): ImgKind {
  if (isDecorByUrl(url)) return 'decor';
  if (width < 200 || height < 120) return 'decor';
  const ratio = width / height;
  if (ratio > 5 || ratio < 0.35) return 'decor';
  if (width < 420) return 'small';
  return 'big';
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19 12H5m6-6-6 6 6 6" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="19" r="2.5" />
      <path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" />
      <path d="m18.5 16 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />
    </svg>
  );
}

function ArticleFacts({
  item,
  species,
  onShare,
  compact = false,
}: {
  item: ItemDetail;
  species: string[];
  onShare: () => void;
  compact?: boolean;
}) {
  const score = Math.max(0, Math.min(100, item.qualityScore || 0));
  const category = species.map((value) => speciesNames[value] || value).join('、') || '综合';

  return (
    <div className={`article-facts${compact ? ' article-facts-compact' : ''}`}>
      <div className="article-facts-heading">文章信息</div>
      <div className="article-source-block">
        <span>信源</span>
        <strong>{item.source.nameZh || item.source.name}</strong>
        <small>{item.source.sourceType}</small>
      </div>
      <dl className="article-facts-list">
        <div>
          <dt>推荐等级</dt>
          <dd><span className={`article-tier article-tier-${item.source.tier.toLowerCase().replace('.', '')}`}>{item.source.tier}</span></dd>
        </div>
        <div className="article-score-row">
          <dt>质量分</dt>
          <dd><strong>{Math.round(score)}</strong><span>/ 100</span></dd>
        </div>
        <div>
          <dt>分类</dt>
          <dd>{category}</dd>
        </div>
      </dl>
      <div className="article-score-track" aria-hidden="true">
        <span style={{ transform: `scaleX(${score / 100})` }} />
      </div>
      {item.isFeatured && (
        <div className="article-selected-note"><SparkIcon />本文入选精选</div>
      )}
      <button type="button" className="article-share-button" onClick={onShare}>
        <ShareIcon />分享文章
      </button>
    </div>
  );
}

function FeaturedReason({ reason, mobile = false }: { reason: string; mobile?: boolean }) {
  return (
    <section className={`article-reason-card${mobile ? ' article-reason-mobile' : ''}`} aria-label="精选理由">
      <span className="article-reason-quote" aria-hidden="true">“</span>
      <div className="article-reason-label"><SparkIcon />精选理由</div>
      <p>{reason}</p>
      <div className="article-reason-footer">为什么值得读</div>
    </section>
  );
}

function DetailState({ children }: { children: ReactNode }) {
  return (
    <>
      <Sidebar />
      <main className="flex-1 min-h-screen" style={{ background: 'var(--bg-main)' }}>
        <div className="article-page"><div className="article-state">{children}</div></div>
      </main>
    </>
  );
}

function DetailContent() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id');
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [imgDims, setImgDims] = useState<Record<string, { w: number; h: number }>>({});
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState('');

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null);
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [lightbox]);

  useEffect(() => {
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) return;
    let active = true;
    fetch(`${BASE_PATH}/data/items/${encodeURIComponent(id)}.json`)
      .then((response) => {
        if (!response.ok) throw new Error('Not found');
        return response.json() as Promise<ItemDetail>;
      })
      .then((data) => {
        if (!active) return;
        setImgDims({});
        setImgFailed({});
        setLightbox(null);
        setShareOpen(false);
        setShowOriginal(false);
        setItem(data);
      })
      .catch(() => { if (active) setItem(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return <DetailState><div><h2>请从文章列表进入</h2><a href={`${BASE_PATH}/`}>返回首页</a></div></DetailState>;
  }
  if (loading) return <DetailState>加载中...</DetailState>;
  if (!item) {
    return <DetailState><div><h2>文章未找到</h2><a href={`${BASE_PATH}/`}>返回首页</a></div></DetailState>;
  }

  const species = item.species.split(',').filter(Boolean);
  const contentParagraphs = item.contentFull ? item.contentFull.split(/\n{2,}/).filter(Boolean) : [];
  const translationParagraphs = (() => {
    if (!item.translationZh) return [];
    let paragraphs = item.translationZh.split(/\n{2,}/).filter(Boolean);
    if (paragraphs.length <= 1) paragraphs = item.translationZh.split(/\n/).filter(Boolean);
    if (paragraphs.length <= 1 && item.translationZh.length > 200) {
      const sentences = item.translationZh.split(/(?<=[。！？])/);
      paragraphs = [];
      for (let index = 0; index < sentences.length; index += 3) {
        paragraphs.push(sentences.slice(index, index + 3).join(''));
      }
    }
    return paragraphs;
  })();

  const rawImages = [...new Set(item.images || [])].filter(
    (image): image is string => typeof image === 'string' && image.startsWith('http'),
  );
  const classified = rawImages
    .filter((url) => !isDecorByUrl(url) && !imgFailed[url])
    .map((url) => {
      const dims = imgDims[url];
      if (dims) return { url, kind: classifyBySize(url, dims.w, dims.h), ratio: dims.w / dims.h };
      return { url, kind: 'big' as ImgKind, ratio: 16 / 9 };
    })
    .filter((image) => image.kind !== 'decor');

  const registerImg = (url: string) => ({
    onLoad: (event: SyntheticEvent<HTMLImageElement>) => {
      const { naturalWidth: w, naturalHeight: h } = event.currentTarget;
      setImgDims((previous) => (previous[url] ? previous : { ...previous, [url]: { w, h } }));
    },
    onError: () => {
      setImgFailed((previous) => (previous[url] ? previous : { ...previous, [url]: true }));
    },
  });

  const renderInlineImage = (image: ClassifiedImg) => (
    <figure key={image.url} className={`article-image${image.kind === 'small' ? ' article-image-small' : ''}`}>
      <button type="button" className="article-image-button" onClick={() => setLightbox(image.url)} aria-label="放大查看正文配图">
        <img src={image.url} alt="" className="article-image-el" loading="lazy" decoding="async" {...registerImg(image.url)} />
      </button>
    </figure>
  );

  const renderBody = () => {
    const isZh = Boolean(!showOriginal && item.translationZh);
    const paragraphs = isZh ? translationParagraphs : contentParagraphs;
    const insertions = new Map<number, ClassifiedImg[]>();

    classified.forEach((image, imageIndex) => {
      if (paragraphs.length === 0) {
        insertions.set(0, classified);
        return;
      }
      const afterParagraph = classified.length === 1
        ? Math.min(2, paragraphs.length)
        : Math.max(1, Math.min(paragraphs.length, Math.round(((imageIndex + 1) * paragraphs.length) / (classified.length + 1))));
      const paragraphIndex = afterParagraph - 1;
      insertions.set(paragraphIndex, [...(insertions.get(paragraphIndex) || []), image]);
    });

    if (paragraphs.length === 0) {
      return <div className="article-image-sequence">{classified.map(renderInlineImage)}</div>;
    }

    const output: ReactNode[] = [];
    paragraphs.forEach((paragraph, paragraphIndex) => {
      output.push(<p key={`p-${paragraphIndex}`}>{isZh ? renderBoldText(paragraph) : paragraph}</p>);
      const images = insertions.get(paragraphIndex);
      if (images?.length) {
        output.push(
          <div className="article-image-sequence" key={`images-${paragraphIndex}`}>
            {images.map(renderInlineImage)}
          </div>,
        );
      }
    });
    return output;
  };

  const openShare = () => {
    setShareUrl(window.location.href);
    setShareOpen(true);
  };

  const publishedAt = item.publishedAt ? new Date(item.publishedAt) : null;
  const hasValidDate = publishedAt && publishedAt.getTime() > 0;

  return (
    <>
      <Sidebar />
      <main className="flex-1 min-h-screen" style={{ background: 'var(--bg-main)' }}>
        <div className="article-page">
          <div className="article-layout">
            <aside className="article-left-rail">
              <nav className="article-nav" aria-label="文章导航">
                <button type="button" onClick={() => window.history.back()} className="article-back">
                  <BackIcon />返回
                </button>
              </nav>
              <ArticleFacts item={item} species={species} onShare={openShare} />
            </aside>

            <article className="article-main">
              <header className="article-header">
                {item.titleZh && <h1 className="article-title-zh">{item.titleZh}</h1>}
                {item.titleEn && <h2 className="article-title-en">{item.titleEn}</h2>}
                <div className="article-info">
                  {item.author && <span>作者：{item.author}</span>}
                  {hasValidDate && (
                    <time dateTime={publishedAt.toISOString()}>
                      {publishedAt.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })}
                      {' '}
                      {publishedAt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                    </time>
                  )}
                </div>
              </header>

              <div className="article-mobile-facts">
                <ArticleFacts item={item} species={species} onShare={openShare} compact />
              </div>

              {item.summaryZh && (
                <section className="article-summary" aria-label="AI 摘要">
                  <span className="article-section-label">AI 摘要</span>
                  <p>{item.summaryZh}</p>
                </section>
              )}

              {item.featuredReason && <FeaturedReason reason={item.featuredReason} mobile />}

              {(item.contentFull || item.translationZh || classified.length > 0) && (
                <section className="article-body" aria-label={showOriginal ? '原文' : '正文'}>
                  <div className="article-body-header">
                    <span>{item.translationZh ? 'AI 翻译 · 中文' : '原文'}</span>
                    {item.translationZh && item.contentFull && (
                      <button type="button" onClick={() => setShowOriginal(!showOriginal)} className="article-toggle">
                        {showOriginal ? '显示中文' : '显示原文'}
                      </button>
                    )}
                  </div>
                  <div className="article-body-content">{renderBody()}</div>
                </section>
              )}

              {item.techTags && (
                <div className="article-tags" aria-label="技术标签">
                  {item.techTags.split(',').filter(Boolean).map((tag) => <span key={tag}>{tag}</span>)}
                </div>
              )}

              {item.url.startsWith('http') && (
                <div className="article-actions">
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="article-read-original">
                    阅读原文<BackIcon />
                  </a>
                </div>
              )}
            </article>

            {item.featuredReason && (
              <aside className="article-right-rail">
                <FeaturedReason reason={item.featuredReason} />
              </aside>
            )}
          </div>
        </div>

        {lightbox && (
          <div className="article-lightbox" role="dialog" aria-modal="true" aria-label="正文配图" onClick={() => setLightbox(null)}>
            <button type="button" className="article-lightbox-close" aria-label="关闭图片" onClick={() => setLightbox(null)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
            <img src={lightbox} alt="正文配图放大视图" className="article-lightbox-img" onClick={(event) => event.stopPropagation()} />
          </div>
        )}

        {shareOpen && <ShareDialog open onClose={() => setShareOpen(false)} article={item} shareUrl={shareUrl} />}
      </main>
    </>
  );
}

export default function DetailPage() {
  return (
    <Suspense fallback={<DetailState>加载中...</DetailState>}>
      <DetailContent />
    </Suspense>
  );
}
