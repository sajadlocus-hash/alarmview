import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bookmark,
  CandlestickChart,
  Edit3,
  EyeOff,
  FileText,
  Heart,
  ImagePlus,
  KeyRound,
  LineChart,
  Lock,
  LogIn,
  MessageSquare,
  Plus,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CommunityCategory,
  CommunityComment,
  CommunityPost,
  CommunityPostStatus,
} from '../types/trading';
import { Lang, TEXT } from '../i18n/translations';
import {
  addCommunityComment,
  createCommunityPost,
  deleteCommunityComment,
  deleteCommunityPost,
  fetchCommunityFeed,
  fetchCommunitySession,
  fetchPostComments,
  loginWithOwnerPasscode,
  sanitizeCommunityImageUrl,
  setupOwnerPasscode,
  toggleCommunityBookmark,
  toggleCommunityPostLike,
  updateCommunityPost,
  uploadCommunityImage,
} from '../services/communityService';

interface CommunityViewProps {
  user: User | null;
  lang: Lang;
  onSignIn: () => Promise<void>;
  onOpenSymbolChart?: (symbol: string) => void;
  initialPostId?: string | null;
}

function formatPostDate(ms: number, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === 'fa' ? 'fa-IR' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  user,
  lang,
  onSignIn,
  onOpenSymbolChart,
  initialPostId,
}) => {
  const cv = TEXT[lang].communityView;

  // In-memory only Owner Passcode Bearer token (never persisted in localStorage/sessionStorage)
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [needsPasscodeSetup, setNeedsPasscodeSetup] = useState(false);
  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeConfirm, setPasscodeConfirm] = useState('');
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [passcodeBusy, setPasscodeBusy] = useState(false);

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());

  // Visitor filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | CommunityCategory | 'SAVED'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | CommunityPostStatus>('ALL');

  // Comments & media lightbox
  const [expandedCommentsPostId, setExpandedCommentsPostId] = useState<string | null>(initialPostId || null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityComment[]>>({});
  const [commentDraft, setCommentDraft] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string; caption?: string } | null>(null);

  // Toast / inline feedback
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [authPromptVisible, setAuthPromptVisible] = useState(false);

  // Owner-only Publishing Studio state
  const [studioOpen, setStudioOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<CommunityPost | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCaption, setFormCaption] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState<CommunityCategory>('Analysis');
  const [formStatus, setFormStatus] = useState<CommunityPostStatus>('published');
  const [formSymbol, setFormSymbol] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formCommentsEnabled, setFormCommentsEnabled] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadSessionAndFeed = useCallback(async () => {
    try {
      const [session, feed] = await Promise.all([
        fetchCommunitySession(user, ownerToken),
        fetchCommunityFeed(user, ownerToken),
      ]);
      setIsOwner(session.isOwner);
      setNeedsPasscodeSetup(session.needsPasscodeSetup);
      if (!session.isOwner) {
        setStudioOpen(false);
        setEditingPost(null);
      }
      setPosts(feed.posts);
      setLikedIds(new Set(feed.likedIds));
      setBookmarkedIds(new Set(feed.bookmarkedIds));
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to load Community feed.');
    } finally {
      setFeedLoading(false);
    }
  }, [user, ownerToken]);

  useEffect(() => {
    void loadSessionAndFeed();
  }, [loadSessionAndFeed]);

  // Refresh comments when expanded
  useEffect(() => {
    if (!expandedCommentsPostId) return;
    let active = true;
    const load = async () => {
      const list = await fetchPostComments(user, ownerToken, expandedCommentsPostId);
      if (active) {
        setCommentsByPost((prev) => ({ ...prev, [expandedCommentsPostId]: list }));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [expandedCommentsPostId, user, ownerToken]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (!isOwner && post.status !== 'published') return false;
      if (isOwner && statusFilter !== 'ALL' && post.status !== statusFilter) return false;
      if (categoryFilter === 'SAVED') {
        if (!bookmarkedIds.has(post.id)) return false;
      } else if (categoryFilter !== 'ALL' && post.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        post.title.toLowerCase().includes(q) ||
        post.caption.toLowerCase().includes(q) ||
        post.description.toLowerCase().includes(q) ||
        post.symbol.toLowerCase().includes(q) ||
        post.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [posts, isOwner, statusFilter, categoryFilter, bookmarkedIds, searchQuery]);

  const resetStudioForm = () => {
    setEditingPost(null);
    setFormTitle('');
    setFormCaption('');
    setFormDescription('');
    setFormCategory('Analysis');
    setFormStatus('published');
    setFormSymbol('');
    setFormTags('');
    setFormImageUrl('');
    setFormCommentsEnabled(true);
    setFormError(null);
  };

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError(null);
    const code = passcodeInput.trim();
    if (code.length < 6) {
      setPasscodeError(cv.passcodeTooShort);
      return;
    }
    if (needsPasscodeSetup && code !== passcodeConfirm.trim()) {
      setPasscodeError(cv.passcodeMismatch);
      return;
    }
    setPasscodeBusy(true);
    try {
      const token = needsPasscodeSetup
        ? await setupOwnerPasscode(code)
        : await loginWithOwnerPasscode(code);
      setOwnerToken(token);
      setPasscodeInput('');
      setPasscodeConfirm('');
      setPasscodeModalOpen(false);
      setIsOwner(true);
      setNeedsPasscodeSetup(false);
      setStudioOpen(true);
      showToast('ok', cv.passcodeUnlockedToast);
    } catch (err) {
      setPasscodeError(err instanceof Error ? err.message : 'Passcode verification failed.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  const handleStartEdit = (post: CommunityPost) => {
    if (!isOwner) return;
    setEditingPost(post);
    setFormTitle(post.title);
    setFormCaption(post.caption);
    setFormDescription(post.description);
    setFormCategory(post.category);
    setFormStatus(post.status);
    setFormSymbol(post.symbol);
    setFormTags(post.tags.join(', '));
    setFormImageUrl(post.imageUrl);
    setFormCommentsEnabled(post.commentsEnabled);
    setFormError(null);
    setStudioOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isOwner) return;
    setUploadingImage(true);
    setFormError(null);
    try {
      const uploadedUrl = await uploadCommunityImage(user, ownerToken, file);
      setFormImageUrl(uploadedUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setFormError(msg);
      showToast('err', msg);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSavePost = async (overrideStatus?: CommunityPostStatus) => {
    if (!isOwner) return;
    setFormError(null);

    const hasAnyContent =
      formTitle.trim().length > 0 ||
      formDescription.trim().length > 0 ||
      formCaption.trim().length > 0 ||
      formImageUrl.trim().length > 0;
    if (!hasAnyContent) {
      setFormError(cv.emptyPostWarn);
      showToast('err', cv.emptyPostWarn);
      return;
    }

    setSavingPost(true);
    try {
      const nextStatus = overrideStatus ?? formStatus;
      const input = {
        title: formTitle,
        caption: formCaption,
        description: formDescription,
        category: formCategory,
        status: nextStatus,
        imageUrl: formImageUrl ? sanitizeCommunityImageUrl(formImageUrl) : '',
        symbol: formSymbol,
        tags: formTags
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        commentsEnabled: formCommentsEnabled,
      };
      if (editingPost) {
        await updateCommunityPost(user, ownerToken, editingPost.id, input);
        showToast('ok', cv.postUpdatedToast);
      } else {
        await createCommunityPost(user, ownerToken, input);
        showToast('ok', nextStatus === 'draft' ? cv.postDraftToast : cv.postCreatedToast);
      }
      resetStudioForm();
      setStudioOpen(false);
      await loadSessionAndFeed();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to publish post.';
      setFormError(msg);
      showToast('err', msg);
    } finally {
      setSavingPost(false);
    }
  };

  const handleQuickStatusChange = async (post: CommunityPost, nextStatus: CommunityPostStatus) => {
    if (!isOwner) return;
    try {
      await updateCommunityPost(user, ownerToken, post.id, {
        title: post.title,
        caption: post.caption,
        description: post.description,
        category: post.category,
        status: nextStatus,
        imageUrl: post.imageUrl,
        symbol: post.symbol,
        tags: post.tags,
        commentsEnabled: post.commentsEnabled,
      });
      await loadSessionAndFeed();
      showToast('ok', cv.postUpdatedToast);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleConfirmDeletePost = async (post: CommunityPost) => {
    if (!isOwner) return;
    setDeletingPostId(post.id);
    try {
      await deleteCommunityPost(user, ownerToken, post.id);
      setConfirmDeleteId(null);
      if (editingPost?.id === post.id) {
        resetStudioForm();
        setStudioOpen(false);
      }
      await loadSessionAndFeed();
      showToast('ok', cv.postDeletedToast);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to delete post.');
    } finally {
      setDeletingPostId(null);
    }
  };

  const isAuthenticatedActor = Boolean((user && user.emailVerified) || ownerToken);

  const handleToggleLike = async (post: CommunityPost) => {
    if (!isAuthenticatedActor) {
      setAuthPromptVisible(true);
      return;
    }
    try {
      const res = await toggleCommunityPostLike(user, ownerToken, post.id);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (res.liked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, likesCount: res.likesCount } : p))
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not update like.');
    }
  };

  const handleToggleBookmark = async (post: CommunityPost) => {
    if (!isAuthenticatedActor) {
      setAuthPromptVisible(true);
      return;
    }
    try {
      const saved = await toggleCommunityBookmark(user, ownerToken, post.id);
      setBookmarkedIds((prev) => {
        const next = new Set(prev);
        if (saved) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not update bookmark.');
    }
  };

  const handleSharePost = async (post: CommunityPost) => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?tab=community&post=${encodeURIComponent(post.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, text: post.caption || post.title, url: shareUrl });
        return;
      }
    } catch {
      // User cancelled native share or unsupported; fall back to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('ok', cv.copiedToast);
    } catch {
      showToast('err', 'Could not copy link.');
    }
  };

  const handleSubmitComment = async (postId: string) => {
    if (!isAuthenticatedActor) {
      setAuthPromptVisible(true);
      return;
    }
    const clean = commentDraft.trim();
    if (!clean) return;
    setCommentBusy(true);
    try {
      const res = await addCommunityComment(user, ownerToken, postId, clean);
      setCommentDraft('');
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), res.comment],
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentsCount: res.commentsCount } : p))
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    if (!isAuthenticatedActor) return;
    try {
      const nextCount = await deleteCommunityComment(user, ownerToken, postId, commentId);
      setCommentsByPost((prev) => ({
        ...prev,
        [postId]: (prev[postId] || []).filter((c) => c.id !== commentId),
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentsCount: nextCount } : p))
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not delete comment.');
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-bold text-slate-900 dark:text-white">{cv.title}</h1>
            {isOwner && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded">
                <ShieldCheck className="w-3.5 h-3.5" />
                {cv.ownerBadge}
              </span>
            )}
          </div>
          <p className="text-slate-500 dark:text-slate-400">{cv.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isOwner ? (
            <button
              type="button"
              onClick={() => {
                setPasscodeError(null);
                setPasscodeModalOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>{cv.ownerAccessBtn}</span>
            </button>
          ) : (
            <>
              {ownerToken && (
                <button
                  type="button"
                  onClick={() => {
                    setOwnerToken(null);
                    setStudioOpen(false);
                    setEditingPost(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{cv.lockOwnerBtn}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (studioOpen && editingPost) {
                    resetStudioForm();
                  } else {
                    setStudioOpen((prev) => !prev);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                  studioOpen
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
              >
                {studioOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{studioOpen ? cv.closeStudioBtn : cv.openStudioBtn}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline Owner Passcode / First-Run Setup Form */}
      {!isOwner && passcodeModalOpen && (
        <form
          onSubmit={handlePasscodeSubmit}
          className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/70 rounded-lg p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {needsPasscodeSetup ? cv.passcodeSetupTitle : cv.passcodeLoginTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setPasscodeModalOpen(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-slate-500 dark:text-slate-400">
            {needsPasscodeSetup ? cv.passcodeSetupDesc : cv.passcodeLoginDesc}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              dir="ltr"
              autoFocus
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder={cv.passcodePlaceholder}
              className="flex-1 min-w-[200px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
            {needsPasscodeSetup && (
              <input
                type="password"
                dir="ltr"
                value={passcodeConfirm}
                onChange={(e) => setPasscodeConfirm(e.target.value)}
                placeholder={cv.passcodeConfirmPlaceholder}
                className="flex-1 min-w-[200px] px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            )}
            <button
              type="submit"
              disabled={passcodeBusy}
              className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-md disabled:opacity-50"
            >
              {needsPasscodeSetup ? cv.passcodeSaveBtn : cv.passcodeUnlockBtn}
            </button>
          </div>
          {passcodeError && (
            <p className="text-rose-600 dark:text-rose-400 font-medium">{passcodeError}</p>
          )}
        </form>
      )}

      {/* Inline Toast */}
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-md border flex items-center justify-between ${
            toast.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span className="font-medium">{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="hover:opacity-75 ms-4">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sign-in Prompt for Guests Clicking Like / Comment / Save */}
      {authPromptVisible && !isAuthenticatedActor && (
        <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sky-900 dark:text-sky-200 font-medium">
            <Lock className="w-4 h-4 shrink-0" />
            <span>{cv.signInToInteract}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAuthPromptVisible(false);
                void onSignIn();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-md"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{cv.signInBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setAuthPromptVisible(false)}
              className="p-1 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* OWNER-ONLY PUBLISHING STUDIO (Rendered ONLY when verified owner) */}
      {isOwner && studioOpen && (
        <section className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-900/70 rounded-lg p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingPost ? cv.editPostTitle : cv.newPostTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                resetStudioForm();
                setStudioOpen(false);
              }}
              className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2 space-y-1">
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                {cv.titleLabel}
              </label>
              <input
                type="text"
                maxLength={160}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder={cv.titlePlaceholder}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  {cv.categoryLabel}
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value === 'Notes' ? 'Notes' : 'Analysis')}
                  className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="Analysis">{cv.filterAnalysis}</option>
                  <option value="Notes">{cv.filterNotes}</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  {cv.statusLabel}
                </label>
                <select
                  value={formStatus}
                  onChange={(e) => {
                    const v = e.target.value;
                    setFormStatus(v === 'draft' ? 'draft' : v === 'archived' ? 'archived' : 'published');
                  }}
                  className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="published">{cv.statusPublished}</option>
                  <option value="draft">{cv.statusDraft}</option>
                  <option value="archived">{cv.statusArchived}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2 space-y-1">
              <label className="block font-semibold text-slate-700 dark:text-slate-300">
                {cv.captionLabel}
              </label>
              <input
                type="text"
                maxLength={300}
                value={formCaption}
                onChange={(e) => setFormCaption(e.target.value)}
                placeholder={cv.captionPlaceholder}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  {cv.symbolLabel}
                </label>
                <input
                  type="text"
                  maxLength={24}
                  dir="ltr"
                  value={formSymbol}
                  onChange={(e) => setFormSymbol(e.target.value.toUpperCase())}
                  placeholder={cv.symbolPlaceholder}
                  className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white font-mono-num focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-semibold text-slate-700 dark:text-slate-300">
                  {cv.tagsLabel}
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                  placeholder={cv.tagsPlaceholder}
                  className="w-full px-2.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              {cv.descLabel}
            </label>
            <textarea
              rows={5}
              maxLength={5000}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder={cv.descPlaceholder}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 leading-relaxed"
            />
          </div>

          {/* Image Upload & Preview */}
          <div className="space-y-2 p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              {cv.imageSectionLabel}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleImageFileSelect}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold rounded-md disabled:opacity-50"
              >
                <ImagePlus className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>{uploadingImage ? cv.uploadingImage : cv.uploadImageBtn}</span>
              </button>

              <input
                type="url"
                dir="ltr"
                maxLength={500}
                value={formImageUrl}
                onChange={(e) => setFormImageUrl(e.target.value)}
                placeholder={cv.imageUrlPlaceholder}
                className="flex-1 min-w-[220px] px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />

              {formImageUrl && (
                <button
                  type="button"
                  onClick={() => setFormImageUrl('')}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{cv.removeImageBtn}</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{cv.imageHint}</p>

            {formImageUrl && (
              <div className="mt-2 max-w-md rounded-md overflow-hidden border border-slate-200 dark:border-slate-800 bg-black/5">
                <img
                  src={formImageUrl}
                  alt={formTitle || 'Post preview'}
                  className="w-full max-h-64 object-contain bg-slate-950/80"
                />
              </div>
            )}
          </div>

          {formError && (
            <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md text-rose-700 dark:text-rose-300 font-medium">
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-700 dark:text-slate-300 font-medium">
              <input
                type="checkbox"
                checked={formCommentsEnabled}
                onChange={(e) => setFormCommentsEnabled(e.target.checked)}
                className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <span>{cv.commentsEnabledLabel}</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  resetStudioForm();
                  setStudioOpen(false);
                }}
                className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-md"
              >
                {cv.cancelEditBtn}
              </button>

              {!editingPost && (
                <button
                  type="button"
                  disabled={savingPost || uploadingImage}
                  onClick={() => void handleSavePost('draft')}
                  className="px-3.5 py-2 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 text-amber-800 dark:text-amber-300 font-semibold rounded-md disabled:opacity-50"
                >
                  {cv.saveDraftBtn}
                </button>
              )}

              <button
                type="button"
                disabled={savingPost || uploadingImage}
                onClick={() => void handleSavePost()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-md disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{editingPost ? cv.updatePostBtn : cv.publishBtn}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={cv.searchPlaceholder}
            className="w-full ps-9 pe-8 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: cv.filterAll, Icon: null },
              { id: 'Analysis', label: cv.filterAnalysis, Icon: LineChart },
              { id: 'Notes', label: cv.filterNotes, Icon: FileText },
              ...(isAuthenticatedActor
                ? [{ id: 'SAVED' as const, label: cv.filterSaved, Icon: Bookmark }]
                : []),
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategoryFilter(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors ${
                categoryFilter === id
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {Icon && <Icon className="w-3.5 h-3.5" />}
              <span>{label}</span>
            </button>
          ))}

          {isOwner && (
            <select
              value={statusFilter}
              onChange={(e) => {
                const v = e.target.value;
                setStatusFilter(
                  v === 'published' ? 'published' : v === 'draft' ? 'draft' : v === 'archived' ? 'archived' : 'ALL'
                );
              }}
              className="ms-1 px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">{cv.statusAll}</option>
              <option value="published">{cv.statusPublished}</option>
              <option value="draft">{cv.statusDraft}</option>
              <option value="archived">{cv.statusArchived}</option>
            </select>
          )}
        </div>
      </div>

      {/* Feed Body */}
      {feedLoading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center text-slate-500 dark:text-slate-400">
          {cv.loadingFeed}
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-10 text-center space-y-2">
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{cv.emptyFeedTitle}</p>
          <p className="text-slate-500 dark:text-slate-400">{cv.emptyFeedDesc}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredPosts.map((post) => {
            const isLiked = likedIds.has(post.id);
            const isSaved = bookmarkedIds.has(post.id);
            const commentsOpen = expandedCommentsPostId === post.id;
            const postComments = commentsByPost[post.id] || [];

            return (
              <article
                key={post.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden flex flex-col justify-between"
              >
                <div className="p-5 space-y-3.5">
                  {/* Card Top Metadata */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded ${
                          post.category === 'Analysis'
                            ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                        }`}
                      >
                        {post.category === 'Analysis' ? (
                          <LineChart className="w-3 h-3" />
                        ) : (
                          <FileText className="w-3 h-3" />
                        )}
                        <span>{post.category === 'Analysis' ? cv.filterAnalysis : cv.filterNotes}</span>
                      </span>

                      {post.symbol && (
                        <button
                          type="button"
                          onClick={() => onOpenSymbolChart?.(post.symbol)}
                          title={cv.openChartBtn}
                          dir="ltr"
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono-num font-bold bg-slate-100 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-sky-900 text-slate-800 dark:text-slate-100 rounded transition-colors"
                        >
                          <CandlestickChart className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                          <span>{post.symbol}</span>
                        </button>
                      )}

                      {isOwner && post.status !== 'published' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded">
                          <EyeOff className="w-3 h-3" />
                          <span>{post.status === 'draft' ? cv.statusDraft : cv.statusArchived}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {post.authorName}
                      </span>
                      <span>·</span>
                      <span>{formatPostDate(post.publishedAtMs, lang)}</span>
                    </div>
                  </div>

                  {/* Owner-Only Quick Controls */}
                  {isOwner && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md">
                      <div className="flex items-center gap-1.5">
                        <select
                          value={post.status}
                          onChange={(e) => {
                            const v = e.target.value;
                            const nextStatus: CommunityPostStatus =
                              v === 'draft' ? 'draft' : v === 'archived' ? 'archived' : 'published';
                            void handleQuickStatusChange(post, nextStatus);
                          }}
                          className="px-2 py-1 text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100"
                        >
                          <option value="published">{cv.statusPublished}</option>
                          <option value="draft">{cv.statusDraft}</option>
                          <option value="archived">{cv.statusArchived}</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(post)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/60 rounded"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>{cv.editBtn}</span>
                        </button>

                        {confirmDeleteId === post.id ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                              {cv.confirmDeletePrompt}
                            </span>
                            <button
                              type="button"
                              disabled={deletingPostId === post.id}
                              onClick={() => void handleConfirmDeletePost(post)}
                              className="px-2 py-1 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded"
                            >
                              {deletingPostId === post.id ? cv.deletingBtn : cv.confirmDeleteYes}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded"
                            >
                              {cv.confirmDeleteNo}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(post.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{cv.deleteBtn}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Headline */}
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {post.title}
                  </h3>

                  {/* Optional Image + Caption */}
                  {post.imageUrl && (
                    <figure className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: post.imageUrl,
                            title: post.title,
                            caption: post.caption,
                          })
                        }
                        className="block w-full overflow-hidden rounded-md border border-slate-200 dark:border-slate-800 bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      >
                        <img
                          src={post.imageUrl}
                          alt={post.caption || post.title}
                          loading="lazy"
                          className="w-full max-h-80 object-cover hover:opacity-95 transition-opacity"
                        />
                      </button>
                      {post.caption && (
                        <figcaption className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                          {post.caption}
                        </figcaption>
                      )}
                    </figure>
                  )}

                  {!post.imageUrl && post.caption && (
                    <p className="text-slate-600 dark:text-slate-300 font-medium">{post.caption}</p>
                  )}

                  {/* Full Description */}
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words">
                    {post.description}
                  </p>

                  {/* Interactive Tag Filters */}
                  {post.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {post.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSearchQuery(tag)}
                          className="px-2 py-0.5 text-[11px] bg-slate-100 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-sky-900 text-slate-600 dark:text-slate-300 rounded font-medium"
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Visitor Interaction Bar */}
                <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleLike(post)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                        isLiked
                          ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                      <span className="font-mono-num">{post.likesCount}</span>
                      <span className="hidden sm:inline">{cv.likeBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCommentsPostId((prev) => (prev === post.id ? null : post.id))
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                        commentsOpen
                          ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span className="font-mono-num">{post.commentsCount}</span>
                      <span className="hidden sm:inline">{cv.commentBtn}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleBookmark(post)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                        isSaved
                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-current' : ''}`} />
                      <span>{isSaved ? cv.savedBtn : cv.saveBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSharePost(post)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{cv.shareBtn}</span>
                    </button>
                  </div>
                </div>

                {/* Expandable Comments Section */}
                {commentsOpen && (
                  <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-5 py-4 space-y-3">
                    {!post.commentsEnabled ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        <span>{cv.commentsDisabledNote}</span>
                      </p>
                    ) : (
                      <>
                        {postComments.length === 0 ? (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {cv.noCommentsYet}
                          </p>
                        ) : (
                          <div className="space-y-2.5 max-h-60 overflow-y-auto pe-1">
                            {postComments.map((c) => {
                              const currentActorId = ownerToken
                                ? 'owner:passcode'
                                : user
                                ? `fb:${user.uid}`
                                : '';
                              const canDeleteComment =
                                isAuthenticatedActor &&
                                (isOwner || (currentActorId !== '' && c.authorId === currentActorId));
                              return (
                                <div
                                  key={c.id}
                                  className="p-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 text-[11px]">
                                      <span className="font-bold text-slate-800 dark:text-slate-100">
                                        {c.authorName}
                                      </span>
                                      <span className="text-slate-400">
                                        {formatPostDate(c.createdAtMs, lang)}
                                      </span>
                                    </div>
                                    {canDeleteComment && (
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteComment(post.id, c.id)}
                                        className="text-slate-400 hover:text-rose-500 p-0.5"
                                        title={cv.deleteBtn}
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                  <p className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
                                    {c.body}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {isAuthenticatedActor ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleSubmitComment(post.id);
                            }}
                            className="flex items-center gap-2 pt-1"
                          >
                            <input
                              type="text"
                              maxLength={1000}
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              placeholder={cv.commentPlaceholder}
                              className="flex-1 px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                            />
                            <button
                              type="submit"
                              disabled={commentBusy || !commentDraft.trim()}
                              className="inline-flex items-center gap-1 px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-md disabled:opacity-50"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{cv.postCommentBtn}</span>
                            </button>
                          </form>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {cv.signInToInteract}
                            </span>
                            <button
                              type="button"
                              onClick={() => void onSignIn()}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-md text-[11px]"
                            >
                              <LogIn className="w-3 h-3" />
                              <span>{cv.signInBtn}</span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Read-only footer notice for regular visitors */}
      {!isOwner && (
        <p className="text-center text-[11px] text-slate-400 dark:text-slate-500 pt-2">
          {cv.readOnlyNotice}
        </p>
      )}

      {/* Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-4xl w-full bg-slate-900 border border-slate-800 rounded-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-white truncate">{lightboxImage.title}</div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1 text-slate-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center p-2">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
            {lightboxImage.caption && (
              <div className="px-4 py-2.5 text-xs text-slate-300 border-t border-slate-800">
                {lightboxImage.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
