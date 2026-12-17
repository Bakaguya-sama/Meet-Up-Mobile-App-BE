import type { ApiResponseSchemaHost } from '@nestjs/swagger';

type Schema = ApiResponseSchemaHost['schema'];

const uuid = { type: 'string' as const, format: 'uuid' };
const author: Schema = {
  type: 'object',
  nullable: true,
  properties: {
    id: uuid,
    displayName: { type: 'string' },
    avatarUrl: { type: 'string', nullable: true },
  },
};

const base = {
  id: uuid,
  postId: uuid,
  createdAt: { type: 'string' as const, format: 'date-time' },
  likeCount: { type: 'integer' as const, minimum: 0 },
  likedByMe: { type: 'boolean' as const },
  author,
};
const defineComment = (deleted: boolean): Schema => ({
  type: 'object',
  required: [
    'id',
    'postId',
    'createdAt',
    'likeCount',
    'likedByMe',
    'author',
    'parentCommentId',
    'authorId',
    'content',
    'isDeleted',
  ],
  properties: {
    ...base,
    authorId: { ...uuid, nullable: deleted },
    content: { type: 'string', nullable: deleted },
    parentCommentId: { ...uuid, nullable: true },
    isDeleted: { type: 'boolean', enum: [deleted] },
  },
});

export const activeCommentSchema = defineComment(false);
const deletedCommentSchema = defineComment(true);

export const commentPageSchema: Schema = {
  type: 'object',
  required: ['items', 'parentPlaceholders', 'nextCursor'],
  properties: {
    items: {
      type: 'array',
      items: { oneOf: [activeCommentSchema, deletedCommentSchema] },
    },
    parentPlaceholders: {
      type: 'array',
      description:
        'Deleted parents of replies on this page whose parent is outside items. Merge by ID.',
      items: deletedCommentSchema,
    },
    nextCursor: { type: 'string', nullable: true },
  },
};
