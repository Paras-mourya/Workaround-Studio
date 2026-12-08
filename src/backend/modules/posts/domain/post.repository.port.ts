export const POSTS_REPOSITORY = Symbol('POSTS_REPOSITORY');

export type PostSortMode = 'hot' | 'new' | 'top';

export interface PostView {
  id: string;
  communityId: string;
  communitySlug: string;
  communityTitle: string;
  authorId: string;
  authorUsername: string;
  title: string;
  body: string;
  linkUrl: string | null;
  score: number;
  commentCount: number;
  isLocked: boolean;
  version: number;
  viewerVote: -1 | 0 | 1;
  createdAt: string;
  updatedAt: string;
}

export interface UpdatePostOccInput {
  postId: string;
  expectedVersion: number;
  title?: string;
  body?: string;
  linkUrl?: string | null;
  isLocked?: boolean;
}

export interface IPostsRepository {
  listFeed(params: {
    communitySlug?: string;
    sort: PostSortMode;
    limit: number;
    viewerUserId?: string;
  }): Promise<PostView[]>;
  findById(postId: string, viewerUserId?: string): Promise<PostView | null>;
  create(input: {
    communityId: string;
    authorId: string;
    title: string;
    body: string;
    linkUrl: string | null;
  }): Promise<PostView>;
  updateWithOcc(input: UpdatePostOccInput, viewerUserId?: string): Promise<PostView>;
  deleteById(postId: string): Promise<void>;
}
