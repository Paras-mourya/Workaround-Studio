import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowBigDown,
  ArrowBigUp,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { ApiClientError, useAuth } from '../context/AuthContext.tsx';
import type {
  CommentNodeItem,
  CommunityItem,
  PostItem,
  ProblemDetails,
} from '../types/api.ts';

interface FeedViewProps {
  onOpenAuth: () => void;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export function FeedView({ onOpenAuth }: FeedViewProps) {
  const { user, apiRequest } = useAuth();
  const [communities, setCommunities] = useState<CommunityItem[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [selectedCommunity, setSelectedCommunity] = useState<string>('');
  const [sortMode, setSortMode] = useState<'hot' | 'new' | 'top'>('hot');
  const [isLoading, setIsLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<ProblemDetails | null>(null);

  const [showPostForm, setShowPostForm] = useState(false);
  const [showCommunityForm, setShowCommunityForm] = useState(false);

  const [postCommunitySlug, setPostCommunitySlug] = useState('');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postLinkUrl, setPostLinkUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [newSlug, setNewSlug] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');

  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommentNodeItem[]>>({});
  const [loadingCommentsFor, setLoadingCommentsFor] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostTitle, setEditPostTitle] = useState('');
  const [editPostBody, setEditPostBody] = useState('');
  const [simulateStalePostVersion, setSimulateStalePostVersion] = useState(false);

  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentBody, setEditCommentBody] = useState('');

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorBanner(null);
    try {
      const qs = new URLSearchParams({ sort: sortMode, limit: '30' });
      if (selectedCommunity) {
        qs.set('community', selectedCommunity);
      }

      const [commRes, postRes] = await Promise.all([
        apiRequest<CommunityItem[]>('/api/v1/communities'),
        apiRequest<PostItem[]>(`/api/v1/posts?${qs.toString()}`),
      ]);

      setCommunities(commRes.data);
      setPosts(postRes.data);
      setPostCommunitySlug((prev) => prev || commRes.data[0]?.slug || '');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    } finally {
      setIsLoading(false);
    }
  }, [apiRequest, selectedCommunity, sortMode]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadComments = useCallback(
    async (postId: string) => {
      setLoadingCommentsFor(postId);
      try {
        const res = await apiRequest<CommentNodeItem[]>(
          `/api/v1/posts/${postId}/comments`,
        );
        setCommentsByPost((prev) => ({ ...prev, [postId]: res.data }));
      } catch (err) {
        if (err instanceof ApiClientError) {
          setErrorBanner(err.problem);
        }
      } finally {
        setLoadingCommentsFor(null);
      }
    },
    [apiRequest],
  );

  const handleToggleComments = (postId: string) => {
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      return;
    }
    setExpandedPostId(postId);
    setReplyingToId(null);
    void loadComments(postId);
  };

  const handleVote = async (
    targetType: 'POST' | 'COMMENT',
    targetId: string,
    value: 1 | -1,
    postIdForComment?: string,
  ) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setErrorBanner(null);
    try {
      const res = await apiRequest<{
        targetType: 'POST' | 'COMMENT';
        targetId: string;
        viewerVote: -1 | 0 | 1;
        score: number;
      }>('/api/v1/votes', {
        method: 'POST',
        body: { targetType, targetId, value },
      });

      if (targetType === 'POST') {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === targetId
              ? { ...p, score: res.data.score, viewerVote: res.data.viewerVote }
              : p,
          ),
        );
      } else if (postIdForComment) {
        await loadComments(postIdForComment);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setErrorBanner(null);
    try {
      await apiRequest<PostItem>('/api/v1/posts', {
        method: 'POST',
        body: {
          communitySlug: postCommunitySlug,
          title: postTitle,
          body: postBody,
          linkUrl: postLinkUrl.trim() || undefined,
        },
      });
      setPostTitle('');
      setPostBody('');
      setPostLinkUrl('');
      setShowPostForm(false);
      await loadData();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCommunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setErrorBanner(null);
    try {
      const res = await apiRequest<CommunityItem>('/api/v1/communities', {
        method: 'POST',
        body: {
          slug: newSlug,
          title: newTitle,
          description: newDescription,
        },
      });
      setNewSlug('');
      setNewTitle('');
      setNewDescription('');
      setShowCommunityForm(false);
      setSelectedCommunity(res.data.slug);
      await loadData();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMembership = async (slug: string) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    try {
      const res = await apiRequest<{ joined: boolean; memberCount: number }>(
        `/api/v1/communities/${slug}/membership`,
        { method: 'POST' },
      );
      setCommunities((prev) =>
        prev.map((c) =>
          c.slug === slug
            ? { ...c, isJoined: res.data.joined, memberCount: res.data.memberCount }
            : c,
        ),
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    }
  };

  const handleAddComment = async (postId: string, parentId: string | null) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    const text = parentId ? replyDraft : commentDraft;
    if (!text.trim()) return;

    setSubmitting(true);
    setErrorBanner(null);
    try {
      await apiRequest<CommentNodeItem>(`/api/v1/posts/${postId}/comments`, {
        method: 'POST',
        body: { body: text, parentId },
      });
      if (parentId) {
        setReplyDraft('');
        setReplyingToId(null);
      } else {
        setCommentDraft('');
      }
      await Promise.all([loadComments(postId), loadData()]);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    setErrorBanner(null);
    try {
      await apiRequest(`/api/v1/posts/${postId}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      if (expandedPostId === postId) {
        setExpandedPostId(null);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    }
  };

  const handleSavePostEdit = async (post: PostItem) => {
    setSubmitting(true);
    setErrorBanner(null);
    const versionToSend = simulateStalePostVersion ? Math.max(0, post.version - 1) : post.version;
    try {
      const res = await apiRequest<PostItem>(`/api/v1/posts/${post.id}`, {
        method: 'PATCH',
        headers: {
          'If-Match': `"v${versionToSend}"`,
        },
        body: {
          title: editPostTitle,
          body: editPostBody,
          expectedVersion: versionToSend,
        },
      });
      setPosts((prev) => prev.map((p) => (p.id === post.id ? res.data : p)));
      setEditingPostId(null);
      setSimulateStalePostVersion(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveCommentEdit = async (node: CommentNodeItem, postId: string) => {
    if (!editCommentBody.trim()) return;
    setSubmitting(true);
    setErrorBanner(null);
    try {
      await apiRequest<CommentNodeItem>(`/api/v1/comments/${node.id}`, {
        method: 'PATCH',
        headers: {
          'If-Match': `"v${node.version}"`,
        },
        body: {
          body: editCommentBody,
          expectedVersion: node.version,
        },
      });
      setEditingCommentId(null);
      setEditCommentBody('');
      await loadComments(postId);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.problem);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const renderCommentTree = (nodes: CommentNodeItem[], postId: string, depth = 0) => {
    return nodes.map((node) => (
      <div
        key={node.id}
        className={depth > 0 ? 'ml-6 pl-4 border-l border-slate-200 mt-3' : 'mt-4'}
      >
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="font-semibold text-slate-800">u/{node.authorUsername}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatRelativeTime(node.createdAt)}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{node.score} pts</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-slate-400">v{node.version}</span>
        </div>

        {editingCommentId === node.id ? (
          <div className="mt-2 space-y-2">
            <textarea
              rows={2}
              value={editCommentBody}
              onChange={(e) => setEditCommentBody(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
            />
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSaveCommentEdit(node, postId)}
                className="rounded-md bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Save (If-Match v{node.version})
              </button>
              <button
                type="button"
                onClick={() => setEditingCommentId(null)}
                className="text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{node.body}</p>
        )}

        <div className="mt-2 flex items-center gap-4 text-xs text-slate-500">
          <button
            type="button"
            onClick={() => handleVote('COMMENT', node.id, 1, postId)}
            className={`inline-flex items-center gap-1 transition-colors ${
              node.viewerVote === 1
                ? 'font-semibold text-orange-600'
                : 'hover:text-slate-900'
            }`}
          >
            <ArrowBigUp className="h-3.5 w-3.5" />
            Upvote
          </button>
          <button
            type="button"
            onClick={() => handleVote('COMMENT', node.id, -1, postId)}
            className={`inline-flex items-center gap-1 transition-colors ${
              node.viewerVote === -1
                ? 'font-semibold text-slate-900'
                : 'hover:text-slate-900'
            }`}
          >
            <ArrowBigDown className="h-3.5 w-3.5" />
            Downvote
          </button>
          <button
            type="button"
            onClick={() => {
              setReplyingToId(replyingToId === node.id ? null : node.id);
              setReplyDraft('');
            }}
            className="hover:text-slate-900 transition-colors"
          >
            Reply
          </button>
          {user &&
            (user.id === node.authorId ||
              user.role === 'ADMIN' ||
              user.role === 'MODERATOR') && (
              <button
                type="button"
                onClick={() => {
                  setEditingCommentId(editingCommentId === node.id ? null : node.id);
                  setEditCommentBody(node.body);
                }}
                className="hover:text-slate-900 transition-colors"
              >
                Edit
              </button>
            )}
        </div>

        {replyingToId === node.id && (
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={replyDraft}
              onChange={(e) => setReplyDraft(e.target.value)}
              placeholder={`Reply to u/${node.authorUsername}...`}
              className="flex-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleAddComment(postId, node.id)}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Send className="h-3.5 w-3.5" />
              Post Reply
            </button>
          </div>
        )}

        {node.replies.length > 0 && renderCommentTree(node.replies, postId, depth + 1)}
      </div>
    ));
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Main Feed Column */}
      <div className="lg:col-span-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(['hot', 'new', 'top'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSortMode(mode)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  sortMode === mode
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            {selectedCommunity && (
              <button
                type="button"
                onClick={() => setSelectedCommunity('')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                Clear r/{selectedCommunity}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onOpenAuth();
                  return;
                }
                setShowPostForm((v) => !v);
                setShowCommunityForm(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New Post
            </button>
          </div>
        </div>

        {errorBanner && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          >
            <div className="flex items-center justify-between gap-4">
              <span className="font-semibold">
                {errorBanner.status} · {errorBanner.code}
              </span>
              <span className="font-mono text-xs text-red-700">
                {errorBanner.requestId}
              </span>
            </div>
            <p className="mt-1 text-red-800">{errorBanner.detail}</p>
            {errorBanner.errors && errorBanner.errors.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs text-red-800 space-y-0.5">
                {errorBanner.errors.map((e, i) => (
                  <li key={i}>
                    <span className="font-mono">{e.field}</span>: {e.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {showPostForm && (
          <form
            onSubmit={handleCreatePost}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Publish New Post</h3>
              <button
                type="button"
                onClick={() => setShowPostForm(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-xs font-medium text-slate-700">
                Community
                <select
                  value={postCommunitySlug}
                  onChange={(e) => setPostCommunitySlug(e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
                >
                  {communities.map((c) => (
                    <option key={c.id} value={c.slug}>
                      r/{c.slug} — {c.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Reference URL (Optional)
                <input
                  type="url"
                  value={postLinkUrl}
                  onChange={(e) => setPostLinkUrl(e.target.value)}
                  placeholder="https://docs.nestjs.com"
                  className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
                />
              </label>
            </div>
            <label className="block text-xs font-medium text-slate-700">
              Title
              <input
                type="text"
                required
                minLength={5}
                value={postTitle}
                onChange={(e) => setPostTitle(e.target.value)}
                placeholder="Share an architectural trade-off or question..."
                className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Body
              <textarea
                required
                minLength={10}
                rows={4}
                value={postBody}
                onChange={(e) => setPostBody(e.target.value)}
                placeholder="Write technical details, benchmarks, or context..."
                className="mt-1.5 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
              />
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
              >
                {submitting ? 'Publishing...' : 'Publish Post'}
              </button>
            </div>
          </form>
        )}

        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white p-5"
              />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-900">
              No discussions in this view yet.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Start the first thread to test the Posts and Votes bounded contexts.
            </p>
            <button
              type="button"
              onClick={() => (user ? setShowPostForm(true) : onOpenAuth())}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              {user ? 'Create First Post' : 'Sign In to Post'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {posts.map((post) => {
              const canDelete =
                user &&
                (user.id === post.authorId ||
                  user.role === 'ADMIN' ||
                  user.role === 'MODERATOR');
              const isExpanded = expandedPostId === post.id;

              return (
                <article key={post.id} className="p-5">
                  <div className="flex gap-4">
                    {/* Vote rail */}
                    <div className="flex flex-col items-center gap-0.5 pt-0.5 shrink-0">
                      <button
                        type="button"
                        aria-label="Upvote post"
                        onClick={() => handleVote('POST', post.id, 1)}
                        className={`rounded p-1 transition-colors ${
                          post.viewerVote === 1
                            ? 'text-orange-600 bg-orange-50'
                            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                        }`}
                      >
                        <ArrowBigUp className="h-5 w-5" />
                      </button>
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-800">
                        {post.score}
                      </span>
                      <button
                        type="button"
                        aria-label="Downvote post"
                        onClick={() => handleVote('POST', post.id, -1)}
                        className={`rounded p-1 transition-colors ${
                          post.viewerVote === -1
                            ? 'text-slate-900 bg-slate-200'
                            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                        }`}
                      >
                        <ArrowBigDown className="h-5 w-5" />
                      </button>
                    </div>

                    {/* Post content */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <button
                          type="button"
                          onClick={() => setSelectedCommunity(post.communitySlug)}
                          className="font-semibold text-slate-800 hover:text-orange-600 transition-colors"
                        >
                          r/{post.communitySlug}
                        </button>
                        <span aria-hidden="true">·</span>
                        <span>Posted by u/{post.authorUsername}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatRelativeTime(post.createdAt)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-400">
                          v{post.version}
                        </span>
                      </div>

                      {editingPostId === post.id ? (
                        <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                          <input
                            type="text"
                            value={editPostTitle}
                            onChange={(e) => setEditPostTitle(e.target.value)}
                            className="block w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-orange-500 focus:outline-none"
                          />
                          <textarea
                            rows={3}
                            value={editPostBody}
                            onChange={(e) => setEditPostBody(e.target.value)}
                            className="block w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                            <label className="inline-flex items-center gap-2 text-slate-600 select-none">
                              <input
                                type="checkbox"
                                checked={simulateStalePostVersion}
                                onChange={(e) => setSimulateStalePostVersion(e.target.checked)}
                                className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                              />
                              <span>
                                Send stale version (v{Math.max(0, post.version - 1)} instead of v{post.version}) to trigger 409 OCC
                              </span>
                            </label>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPostId(null);
                                  setSimulateStalePostVersion(false);
                                }}
                                className="px-2.5 py-1 text-slate-600 hover:text-slate-900"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleSavePostEdit(post)}
                                className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                              >
                                Save Edit
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <h2 className="mt-1.5 text-base font-semibold leading-snug text-slate-900">
                            {post.title}
                          </h2>
                          <p className="mt-2 text-sm leading-relaxed text-slate-600">
                            {post.body}
                          </p>
                        </>
                      )}

                      {post.linkUrl && (
                        <a
                          href={post.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-block font-mono text-xs text-orange-700 hover:underline break-all"
                        >
                          {post.linkUrl}
                        </a>
                      )}

                      <div className="mt-3 flex items-center gap-5 text-xs text-slate-500">
                        <button
                          type="button"
                          onClick={() => handleToggleComments(post.id)}
                          className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900 transition-colors"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span className="font-mono tabular-nums">
                            {post.commentCount}
                          </span>
                          <span>{post.commentCount === 1 ? 'comment' : 'comments'}</span>
                        </button>

                        {canDelete && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                if (editingPostId === post.id) {
                                  setEditingPostId(null);
                                } else {
                                  setEditingPostId(post.id);
                                  setEditPostTitle(post.title);
                                  setEditPostBody(post.body);
                                  setSimulateStalePostVersion(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 transition-colors"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit (OCC)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePost(post.id)}
                              className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="mt-4 border-t border-slate-100 pt-4">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              placeholder={
                                user
                                  ? 'Add a comment to this thread...'
                                  : 'Sign in to join this thread...'
                              }
                              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleAddComment(post.id, null)}
                              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                            >
                              Comment
                            </button>
                          </div>

                          {loadingCommentsFor === post.id ? (
                            <p className="mt-3 text-xs text-slate-500">
                              Loading threaded replies...
                            </p>
                          ) : (commentsByPost[post.id] ?? []).length === 0 ? (
                            <p className="mt-3 text-xs text-slate-500">
                              No comments yet. Be the first to respond.
                            </p>
                          ) : (
                            <div className="mt-2">
                              {renderCommentTree(commentsByPost[post.id] ?? [], post.id)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Communities Directory Rail */}
      <aside className="lg:col-span-4 space-y-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Communities</h3>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onOpenAuth();
                  return;
                }
                setShowCommunityForm((v) => !v);
                setShowPostForm(false);
              }}
              className="text-xs font-medium text-orange-600 hover:text-orange-700 whitespace-nowrap shrink-0"
            >
              {showCommunityForm ? 'Close' : 'New Community'}
            </button>
          </div>

          {showCommunityForm && (
            <form
              onSubmit={handleCreateCommunity}
              className="mt-4 space-y-3 border-t border-slate-100 pt-4"
            >
              <input
                type="text"
                required
                minLength={3}
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="Slug (e.g. distributed_sql)"
                className="block w-full rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
              />
              <input
                type="text"
                required
                minLength={3}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Community title"
                className="block w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
              />
              <textarea
                required
                minLength={10}
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Short description of topics..."
                className="block w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 focus:border-orange-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Create r/{newSlug || 'community'}
              </button>
            </form>
          )}

          <div className="mt-4 divide-y divide-slate-100">
            {communities.map((comm) => (
              <div key={comm.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCommunity(
                        selectedCommunity === comm.slug ? '' : comm.slug,
                      )
                    }
                    className="text-left min-w-0"
                  >
                    <p
                      className={`text-sm font-semibold truncate ${
                        selectedCommunity === comm.slug
                          ? 'text-orange-600'
                          : 'text-slate-900 hover:text-orange-600'
                      }`}
                    >
                      r/{comm.slug}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">
                      {comm.description}
                    </p>
                    <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">
                      {comm.memberCount} members · by u/{comm.creatorUsername}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleMembership(comm.slug)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      comm.isJoined
                        ? 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {comm.isJoined ? 'Joined' : 'Join'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
