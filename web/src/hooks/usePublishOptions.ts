import { useState } from 'react';

export function usePublishOptions() {
  const [showPublishOptions, setShowPublishOptions] = useState(false);
  const [showCreatePost, setShowCreatePost] = useState(false);

  const openPublishOptions = () => setShowPublishOptions(true);
  const closePublishOptions = () => setShowPublishOptions(false);
  const openCreatePost = () => setShowCreatePost(true);
  const closeCreatePost = () => setShowCreatePost(false);

  return {
    showPublishOptions,
    showCreatePost,
    openPublishOptions,
    closePublishOptions,
    openCreatePost,
    closeCreatePost,
    setShowPublishOptions,
    setShowCreatePost
  };
}