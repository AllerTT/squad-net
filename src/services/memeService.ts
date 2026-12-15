import { compressImageFile } from '../lib/imageCompression';
import { requireSupabase } from '../lib/supabase';
import { mapSupabaseErrorToRussian } from '../lib/supabaseErrors';
import type { StickerOrMeme, StickerOrMemeKind } from '../types/domain';

const STORAGE_BUCKET = 'stickers-memes';

export const memeService = {
  async listStickersAndMemes(): Promise<StickerOrMeme[]> {
    const client = requireSupabase();
    const { data, error } = await client
      .from('stickers_and_memes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return (data ?? []) as StickerOrMeme[];
  },

  async uploadImageOnly(
    fileOrBlob: Blob | File,
    prefix = 'img',
    options?: { temp?: boolean },
  ): Promise<string> {
    const client = requireSupabase();
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();

    if (authError || !user) {
      throw new Error('Требуется авторизация');
    }

    const compressed = await compressImageFile(fileOrBlob);
    const mime = compressed.type || fileOrBlob.type || 'image/png';
    const ext =
      mime === 'image/webp'
        ? 'webp'
        : mime === 'image/jpeg'
          ? 'jpg'
          : fileOrBlob instanceof File && fileOrBlob.name.includes('.')
            ? (fileOrBlob.name.split('.').pop()?.toLowerCase() ?? 'png')
            : 'png';

    const basePath = `${user.id}/${Date.now()}-${prefix}.${ext}`;
    const filePath = options?.temp ? `chat-temp/${basePath}` : basePath;

    const { error: uploadError } = await client.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, compressed, {
        contentType: mime,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(mapSupabaseErrorToRussian(uploadError));
    }

    const { data: publicData } = client.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
    return publicData.publicUrl;
  },

  async uploadAudioFile(
    fileOrBlob: Blob | File,
    options?: { temp?: boolean; prefix?: string },
  ): Promise<string> {
    const client = requireSupabase();
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();

    if (authError || !user) {
      throw new Error('Требуется авторизация');
    }

    const mime = fileOrBlob.type || 'audio/webm';
    const fileName = fileOrBlob instanceof File ? fileOrBlob.name : '';
    const extFromName = fileName.includes('.')
      ? fileName.split('.').pop()?.toLowerCase()
      : undefined;
    const ext =
      extFromName ||
      (mime.includes('mpeg') || mime.includes('mp3')
        ? 'mp3'
        : mime.includes('ogg')
          ? 'ogg'
          : mime.includes('wav')
            ? 'wav'
            : 'webm');

    const prefix = options?.prefix ?? 'audio';
    const folder = options?.temp ? 'chat-audio/temp' : 'chat-audio';
    const filePath = `${folder}/${user.id}/${Date.now()}-${prefix}.${ext}`;

    const { error: uploadError } = await client.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, fileOrBlob, {
        contentType: mime,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(mapSupabaseErrorToRussian(uploadError));
    }

    const { data: publicData } = client.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
    return publicData.publicUrl;
  },

  async saveChatMediaToMemes(
    messageId: string,
    imageUrl: string,
    title?: string | null,
    _roomId: string | null = null,
  ): Promise<StickerOrMeme> {
    const client = requireSupabase();
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();

    if (authError || !user) {
      throw new Error('Требуется авторизация');
    }

    const trimmedTitle = title?.trim() ? title.trim().slice(0, 80) : null;

    const { data: rpcData, error: rpcError } = await client.rpc('save_chat_media_to_memes', {
      p_message_id: messageId,
      p_title: trimmedTitle,
    });

    if (!rpcError && rpcData) {
      return rpcData as StickerOrMeme;
    }

    // Fallback when migration 004 is not yet applied or RPC hits an edge case
    const cleanTitle = (trimmedTitle || 'Мем из чата').slice(0, 80);
    const { data, error } = await client
      .from('stickers_and_memes')
      .insert({
        owner_id: user.id,
        room_id: null,
        title: cleanTitle,
        kind: 'meme',
        image_url: imageUrl,
        is_shared: false,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(mapSupabaseErrorToRussian(error ?? rpcError));
    }

    await client
      .rpc('exempt_media_from_expiry', { p_message_id: messageId })
      .then(() => undefined, () => undefined);

    return data as StickerOrMeme;
  },

  async uploadMemeOrSticker(
    fileOrBlob: Blob | File,
    kind: StickerOrMemeKind,
    title: string,
    tags: string[] = [],
    isShared = false,
    roomId: string | null = null,
  ): Promise<StickerOrMeme> {
    const client = requireSupabase();
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();

    if (authError || !user) {
      throw new Error('Требуется авторизация');
    }

    const cleanTitle = title.trim() || (kind === 'meme' ? 'Без названия' : 'Стикер');
    const imageUrl = await this.uploadImageOnly(fileOrBlob, kind);

    // RLS requires room_id IS NOT NULL and room admin when is_shared = true
    const effectiveShared = Boolean(isShared && roomId);

    const { data, error } = await client
      .from('stickers_and_memes')
      .insert({
        owner_id: user.id,
        room_id: roomId,
        title: cleanTitle,
        kind,
        image_url: imageUrl,
        is_shared: effectiveShared,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(mapSupabaseErrorToRussian(error));
    }

    return {
      ...(data as StickerOrMeme),
      tags,
    };
  },
};
