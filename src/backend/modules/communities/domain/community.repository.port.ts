export const COMMUNITIES_REPOSITORY = Symbol('COMMUNITIES_REPOSITORY');

export interface CommunityView {
  id: string;
  slug: string;
  title: string;
  description: string;
  creatorId: string;
  creatorUsername: string;
  memberCount: number;
  version: number;
  isJoined: boolean;
  createdAt: string;
}

export interface CreateCommunityInput {
  slug: string;
  title: string;
  description: string;
  creatorId: string;
}

export interface UpdateCommunityInput {
  communityId: string;
  expectedVersion: number;
  title?: string;
  description?: string;
}

export interface ICommunitiesRepository {
  listAll(viewerUserId?: string): Promise<CommunityView[]>;
  findBySlug(slug: string, viewerUserId?: string): Promise<CommunityView | null>;
  findById(id: string): Promise<{ id: string; slug: string; creatorId: string } | null>;
  create(input: CreateCommunityInput): Promise<CommunityView>;
  updateWithOcc(input: UpdateCommunityInput, viewerUserId?: string): Promise<CommunityView>;
  toggleMembership(
    communityId: string,
    userId: string,
  ): Promise<{ joined: boolean; memberCount: number }>;
}
