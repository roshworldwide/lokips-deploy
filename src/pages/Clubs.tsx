import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Plus,
  Users,
  Crown,
  Lock,
  TrendingUp,
  Settings,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { SEO } from '@/components/SEO';
import { ROUTE_PATHS } from '@/lib/index';
import { useClubs } from '@/hooks/useClubs';
import { apiErrorMessage } from '@/lib/apiClient';

const categories = [
  'All',
  'Technology',
  'Business',
  'Art',
  'Gaming',
  'Sports',
  'Finance',
  'Entertainment',
  'Education',
  'Science',
];

export default function Clubs() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [showManageDropdown, setShowManageDropdown] = useState(false);

  const { clubs, isLoading, error, toggleJoin, prependClub } =
    useClubs({
      category: selectedCategory === 'All' ? undefined : selectedCategory,
      limit: 100,
    });

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (showManageDropdown && !target.closest('.manage-dropdown-container')) {
        setShowManageDropdown(false);
      }
    }
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [showManageDropdown]);

  const userOwnedClubs = user
    ? clubs.filter((c) => c.ownerId === user.id || c.adminIds.includes(user.id))
    : [];

  const filteredClubs = useMemo(() => {
    if (!searchQuery.trim()) return clubs;
    const q = searchQuery.toLowerCase();
    return clubs.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [clubs, searchQuery]);

  const formatMemberCount = (count: number) => {
    if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
    if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
    return String(count);
  };

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Clubs"
        description="Discover and join communities of like-minded people."
        keywords="clubs, communities, networking"
        canonical={`${window.location.origin}/clubs`}
      />

      {/* Header */}
      <div className="sticky top-[52px] lg:top-0 z-20 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b border-border">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between p-4 gap-3">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold">Clubs</h1>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {userOwnedClubs.length > 0 && (
              <div className="relative manage-dropdown-container flex-1 sm:flex-initial">
                <Button
                  variant="outline"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowManageDropdown(!showManageDropdown);
                  }}
                  className="h-8 px-4 rounded-full text-sm font-semibold w-full sm:w-auto"
                >
                  <Settings className="h-4 w-4 mr-1" />
                  Manage Club
                  <span className="ml-1">▾</span>
                </Button>

                {showManageDropdown && (
                  <div
                    className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] bg-background border border-border rounded-2xl shadow-lg overflow-hidden z-50"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="px-4 py-3 border-b border-border bg-muted/30">
                      <p className="text-sm font-semibold">Your Clubs</p>
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                      {userOwnedClubs.map((club) => (
                        <div
                          key={club.id}
                          onClick={() => {
                            navigate(`/club/${club.id}?manage=true`);
                            setShowManageDropdown(false);
                          }}
                          className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-muted/30"
                        >
                          <Avatar className="w-10 h-10 flex-shrink-0">
                            {club.avatar ? (
                              <AvatarImage src={club.avatar} alt={club.name} />
                            ) : (
                              <AvatarFallback className="text-sm font-bold">
                                {club.name.charAt(0)}
                              </AvatarFallback>
                            )}
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-sm truncate">{club.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {club.memberCount} Members · {club.category ?? 'General'}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            <Button
              onClick={() => navigate('/clubs/create')}
              className="h-8 px-4 rounded-full text-sm font-semibold flex-1 sm:flex-initial"
            >
              <Plus className="h-4 w-4 mr-1" />
              Create Club
            </Button>
          </div>
        </div>

        {/* Search */}
        <div className="px-4 pb-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search clubs by name or tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 h-10 bg-muted/50 border-none rounded-full focus-visible:ring-primary focus-visible:ring-offset-0"
            />
            {searchQuery && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 p-0"
              >
                ×
              </Button>
            )}
          </div>
        </div>

        {/* Category Pills */}
        <div className="px-4 pb-4">
          <div className="flex gap-2 overflow-x-auto scrollbar-hide">
            {categories.map((cat) => (
              <Button
                key={cat}
                variant={selectedCategory === cat ? 'default' : 'outline'}
                size="sm"
                onClick={() => setSelectedCategory(cat)}
                className="rounded-full text-xs whitespace-nowrap px-3 py-1 h-8 flex-shrink-0"
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="p-4 mt-[120px] sm:mt-0">

        <div className="mb-6">
          <h2 className="text-xl font-semibold mb-2">Discover Clubs</h2>
          <p className="text-muted-foreground text-sm">Find and join clubs that match your interests</p>
        </div>

        {/* Loading */}
        {isLoading && (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
            <p className="text-muted-foreground">Loading clubs...</p>
          </div>
        )}

        {/* Error */}
        {error && !isLoading && (
          <div className="text-center py-12">
            <p className="text-destructive mb-4">{apiErrorMessage(error)}</p>
            <Button variant="outline" onClick={() => window.location.reload()}>Retry</Button>
          </div>
        )}

        {/* Clubs Grid */}
        {!isLoading && !error && (
          <div className="space-y-4">
            {filteredClubs.map((club) => {
              const isPending = club.memberStatus === 'pending';
              return (
                <div
                  key={club.id}
                  className="border border-border rounded-2xl p-6 hover:bg-muted/30 transition-colors cursor-pointer"
                  onClick={() => navigate(`/club/${club.id}`)}
                >
                  <div className="flex items-start gap-4">
                    <Avatar className="w-16 h-16 flex-shrink-0">
                      {club.avatar ? <AvatarImage src={club.avatar} /> : null}
                      <AvatarFallback className="text-lg font-bold">
                        {club.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-bold text-lg truncate">{club.name}</h3>
                        {club.isVerified && <Crown className="w-4 h-4 text-primary flex-shrink-0" />}
                        {club.isPrivate && <Lock className="w-4 h-4 text-muted-foreground flex-shrink-0" />}
                      </div>

                      <div className="flex items-center gap-4 mb-2 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Users className="w-4 h-4" />
                          {formatMemberCount(club.memberCount)} Members
                        </span>
                        {club.category && (
                          <Badge variant="secondary" className="text-xs">{club.category}</Badge>
                        )}
                        <div className={`w-2 h-2 rounded-full ${
                          club.activityLevel === 'high' ? 'bg-green-500' :
                          club.activityLevel === 'medium' ? 'bg-yellow-500' : 'bg-gray-500'
                        }`} />
                      </div>

                      <p className="text-sm text-muted-foreground mb-3 line-clamp-2">{club.description}</p>

                      {club.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-3">
                          {club.tags.map((tag) => (
                            <Badge key={tag} variant="outline" className="text-xs">#{tag}</Badge>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-end">
                        <div className="flex items-center gap-2">
                          {club.requiresApproval && <Lock className="w-3 h-3 text-muted-foreground" />}
                          <Button
                            variant={club.isJoined ? 'outline' : 'default'}
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              void toggleJoin(club.id);
                            }}
                            className="rounded-full text-sm"
                            disabled={isPending}
                          >
                            {club.isJoined
                              ? 'Joined'
                              : isPending
                              ? 'Requested · Pending'
                              : club.requiresApproval
                              ? 'Request to Join'
                              : 'Join'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {filteredClubs.length === 0 && (
              <div className="text-center py-12">
                <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-semibold mb-2">No clubs found</h3>
                <p className="text-muted-foreground mb-4">Try adjusting your search or browse different categories</p>
                <Button onClick={() => navigate('/clubs/create')} className="rounded-full">
                  <Plus className="h-4 w-4 mr-2" />
                  Create a Club
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
