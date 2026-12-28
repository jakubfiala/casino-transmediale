import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../../api/queryKeys';
import { useAuth } from '../../../../helpers/AuthContent';
import LoadingSpinner from '../../../loaders/LoadingSpinner';
import { createAdminMarketTag, deleteAdminMarketTag, listAdminMarketTags, updateAdminMarketTag } from '../../../../api/marketTagsApi';
import { emptyTagForm, MarketTagForm } from './MarketTagForm';
import { MarketTagRow } from './MarketTagRow';
import { ReviewNotices } from './ReviewControls';
import type { FormEvent } from 'react';
import type { MarketTagInput } from '../../../../api/marketTagsApi';
import type { AdminMarketTag, AdminMarketTagsResponse } from '../../../../api/types';
import type { MarketTagFormState } from './MarketTagForm';

export const MarketTaxonomyAdmin = () => {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  // Public pages cache the tag list, and markets and topic layouts carry tags; editors list active tags.
  // This page's own list is patched in place.
  const afterTagChange = () => {
    [queryKeys.marketTags(), queryKeys.feeds(), ['market'], ['group'], ['content', 'discovery'], ['admin', 'review']].forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
    queryClient.invalidateQueries({ queryKey: queryKeys.admin('market-tags', 'active') });
  };
  const tagsKey = queryKeys.admin('market-tags', 'all');
  const tagsQuery = useQuery({
    queryKey: tagsKey,
    queryFn: () => listAdminMarketTags({ token, includeInactive: true }),
    enabled: Boolean(token),
    staleTime: 0,
  });
  const tags = tagsQuery.data?.tags || [];
  const setTags = (update: (current: AdminMarketTag[]) => AdminMarketTag[]) =>
    queryClient.setQueryData<AdminMarketTagsResponse>(tagsKey, (data) => data && { ...data, tags: update(data.tags || []) });
  const [form, setForm] = useState(emptyTagForm);
  const [busySlug, setBusySlug] = useState('');
  const [actionError, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const loading = tagsQuery.isPending;
  const error = actionError || (tagsQuery.isError ? tagsQuery.error.message || 'Unable to load market tags.' : '');

  const updateForm = (updates: Partial<MarketTagFormState>) => {
    setForm((current) => ({ ...current, ...updates }));
  };

  const createTag = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccessMessage('');
    try {
      const created = await createAdminMarketTag({ token, tag: form });
      setTags((current) => [...current, created].sort((left, right) => (
        (left.sortOrder - right.sortOrder) || String(left.displayName).localeCompare(String(right.displayName))
      )));
      setForm(emptyTagForm);
      afterTagChange();
      setSuccessMessage(`Created tag ${created.displayName}.`);
    } catch (err) {
      setError((err as Error).message || 'Unable to create market tag.');
    }
  };

  // Runs one change to a tag, reporting its message or error.
  const changeTag = async (tag: AdminMarketTag, fallback: string, change: () => Promise<string>) => {
    setBusySlug(tag.slug);
    setError('');
    setSuccessMessage('');
    try {
      const message = await change();
      afterTagChange();
      setSuccessMessage(message);
      return true;
    } catch (err) {
      setError((err as Error).message || fallback);
      return false;
    } finally {
      setBusySlug('');
    }
  };

  // The server overwrites description, colour and order, so send the current ones along.
  const saveTag = async (tag: AdminMarketTag, changes: MarketTagInput) => {
    const updated = await updateAdminMarketTag({
      token,
      slug: tag.slug,
      tag: { displayName: tag.displayName, description: tag.description || '', colorKey: tag.colorKey || 'slate', sortOrder: tag.sortOrder || 0, ...changes },
    });
    setTags((current) => current.map((item) => (item.slug === updated.slug ? updated : item)));
    return updated;
  };

  const setTagActive = async (tag: AdminMarketTag, isActive: boolean) => {
    if (!isActive) {
      const confirmed = window.confirm(
        `Deactivate "${tag.displayName}"?\n\nIt will stay visible on markets and existing layouts, but it can’t be newly assigned until reactivated.`,
      );
      if (!confirmed) {
        return;
      }
    }

    await changeTag(tag, 'Unable to update market tag.', async () => {
      const updated = await saveTag(tag, { isActive, confirmDeactivate: !isActive });
      return `${updated.displayName} is now ${updated.isActive ? 'active' : 'inactive'}.`;
    });
  };

  const renameTag = (tag: AdminMarketTag, displayName: string) => changeTag(tag, 'Unable to rename market tag.', async () => {
    const updated = await saveTag(tag, { displayName });
    return `Renamed ${tag.displayName} to ${updated.displayName}.`;
  });

  const recolorTag = (tag: AdminMarketTag, colorKey: string) => changeTag(tag, 'Unable to change the tag’s colour.', async () => {
    const updated = await saveTag(tag, { colorKey });
    return `Changed the colour of ${updated.displayName}.`;
  });

  const deleteTag = async (tag: AdminMarketTag) => {
    if (!window.confirm(`Delete "${tag.displayName}" permanently?\n\nIt will be removed from every market that has it, and its topic pins and topic page settings are deleted too. This can’t be undone.`)) return;
    await changeTag(tag, 'Unable to delete market tag.', async () => {
      await deleteAdminMarketTag({ token, slug: tag.slug });
      setTags((current) => current.filter((item) => item.slug !== tag.slug));
      return `Deleted tag ${tag.displayName}.`;
    });
  };

  if (loading) {
    return <LoadingSpinner />;
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="panel panel-pad">
        <h3 className="text-title-sm font-semibold text-fg">Market tags</h3>
        <p className="mt-1 text-body-sm text-fg-secondary">
          Admins and moderators define the tag vocabulary, and can add active tags to a market when creating it or from its page.
        </p>
        <p className="mt-2 text-caption text-warning">
          Deactivating a tag does not remove it from existing markets or topic pins. It only prevents new assignments until the tag is reactivated.
        </p>
      </div>

      <ReviewNotices error={error} success={successMessage} />

      <MarketTagForm form={form} onChange={updateForm} onSubmit={createTag} />

      <div className="grid grid-cols-1 gap-3">
        {tags.map((tag) => (
          <MarketTagRow
            key={tag.slug}
            tag={tag}
            busy={busySlug === tag.slug}
            onToggleActive={() => setTagActive(tag, !tag.isActive)}
            onRename={(displayName) => renameTag(tag, displayName)}
            onRecolor={(colorKey) => recolorTag(tag, colorKey)}
            onDelete={() => deleteTag(tag)}
          />
        ))}
        {!tags.length && (
          <div className="rounded-md border border-dashed border-border-strong p-6 text-center text-body-sm text-fg-muted">
            No tags have been created yet.
          </div>
        )}
      </div>
    </div>
  );
};
