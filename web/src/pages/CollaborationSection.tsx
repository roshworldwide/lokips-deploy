import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  Users, 
  FileCode, 
  Clock, 
  CheckCircle, 
  Eye, 
  EyeOff, 
  GitMerge, 
  Star,
  Upload,
  ArrowLeft,
  MoreVertical,
  Download,
  Trash2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { SEO } from '@/components/SEO';
import { useLanguage } from '@/contexts/LanguageContext';

// Mock data - will be replaced with real data from Supabase
const MOCK_PROJECT = {
  id: '1',
  name: 'AI Image Generator',
  owner: {
    id: 'owner1',
    name: 'John Doe',
    username: 'john_dev',
    avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=John',
  },
  mainLibrary: {
    id: 'main1',
    name: 'Main Library',
    version: '2.3',
    lastUpdated: '2026-03-20',
    files: 45,
    visibility: 'public',
  },
  collaborators: [
    {
      id: 'collab1',
      user: {
        id: 'user1',
        name: 'Sarah Chen',
        username: 'sarah_dev',
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Sarah',
      },
      joinedAt: '2026-03-15',
      workingLibrary: {
        id: 'lib1',
        name: 'Frontend Improvements',
        version: '1.2',
        lastUpdated: '2026-03-22',
        files: 12,
        status: 'ready-for-review',
        visibility: 'private',
      },
    },
    {
      id: 'collab2',
      user: {
        id: 'user2',
        name: 'Alex Johnson',
        username: 'alex_code',
        avatar: 'https://api.dicebear.com/7.x/avataaars/svg?seed=Alex',
      },
      joinedAt: '2026-03-18',
      workingLibrary: {
        id: 'lib2',
        name: 'API Integration',
        version: '1.0',
        lastUpdated: '2026-03-21',
        files: 8,
        status: 'in-progress',
        visibility: 'private',
      },
    },
  ],
};

export default function CollaborationSection() {
  const { t } = useLanguage();
  const { projectId } = useParams();
  const navigate = useNavigate();
  const [currentUserId] = useState('owner1'); // Mock - will come from auth

  const isOwner = currentUserId === MOCK_PROJECT.owner.id;

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'in-progress':
        return <Badge variant="secondary" className="gap-1"><Clock className="w-3 h-3" />{t('wn.in_progress', 'In Progress')}</Badge>;
      case 'ready-for-review':
        return <Badge variant="default" className="gap-1 bg-blue-500"><CheckCircle className="w-3 h-3" />{t('wn.ready_for_review', 'Ready for Review')}</Badge>;
      case 'published':
        return <Badge variant="default" className="gap-1 bg-green-500"><Eye className="w-3 h-3" />{t('wn.published', 'Published')}</Badge>;
      default:
        return <Badge variant="outline">{t('wn.private', 'Private')}</Badge>;
    }
  };

  const getVisibilityBadge = (visibility: string) => {
    return visibility === 'public' ? (
      <Badge variant="outline" className="gap-1"><Eye className="w-3 h-3" />{t('wn.public', 'Public')}</Badge>
    ) : (
      <Badge variant="secondary" className="gap-1"><EyeOff className="w-3 h-3" />{t('wn.private', 'Private')}</Badge>
    );
  };

  return (
    <div className="min-h-screen bg-background pb-24">
      <SEO 
        title={`Collaboration - ${MOCK_PROJECT.name}`}
        description="Manage collaborators and code libraries"
      />

      {/* Header */}
      <div className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors mb-4 group"
          >
            <ArrowLeft className="w-4 h-4 mr-2 group-hover:-translate-x-1 transition-transform" />
            {t('wn.back_to_project', 'Back to Project')}
          </button>
          
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-3xl font-bold flex items-center gap-3">
                <Users className="w-8 h-8" />
                Collaboration
              </h1>
              <p className="text-muted-foreground mt-2">
                {t('wn.project_label', 'Project:')} <span className="font-semibold text-foreground">{MOCK_PROJECT.name}</span>
              </p>
            </div>
            {isOwner && (
              <Button className="gap-2">
                <Users className="w-4 h-4" />
                {t('wn.invite_collaborator', 'Invite Collaborator')}
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Main Library Section */}
        <Card className="p-6 border-2 border-primary/20">
          <div className="flex items-start justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                <Star className="w-6 h-6 text-primary" />
              </div>
              <div>
                <h2 className="text-xl font-bold">{t('wn.main_library', 'Main Library')}</h2>
                <p className="text-sm text-muted-foreground">{t('wn.official_library', 'Official project library')}</p>
              </div>
            </div>
            {getVisibilityBadge(MOCK_PROJECT.mainLibrary.visibility)}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <div>
              <p className="text-sm text-muted-foreground">Version</p>
              <p className="font-semibold">v{MOCK_PROJECT.mainLibrary.version}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Files</p>
              <p className="font-semibold">{MOCK_PROJECT.mainLibrary.files} files</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Last Updated</p>
              <p className="font-semibold">{MOCK_PROJECT.mainLibrary.lastUpdated}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Owner</p>
              <p className="font-semibold">{MOCK_PROJECT.owner.name}</p>
            </div>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" className="gap-2">
              <Download className="w-4 h-4" />
              Download
            </Button>
            {isOwner && (
              <Button variant="outline" className="gap-2">
                <Upload className="w-4 h-4" />
                {t('wn.update_main_library', 'Update Main Library')}
              </Button>
            )}
          </div>
        </Card>

        {/* Collaborators Section */}
        <div>
          <h2 className="text-2xl font-bold mb-4 flex items-center gap-2">
            <Users className="w-6 h-6" />
            Collaborators ({MOCK_PROJECT.collaborators.length})
          </h2>

          <div className="space-y-4">
            {MOCK_PROJECT.collaborators.map((collaborator) => (
              <Card key={collaborator.id} className="p-6">
                {/* Collaborator Info */}
                <div className="flex items-start justify-between mb-6">
                  <div className="flex items-center gap-4">
                    <Avatar className="w-12 h-12">
                      <AvatarImage src={collaborator.user.avatar} />
                      <AvatarFallback>{collaborator.user.name[0]}</AvatarFallback>
                    </Avatar>
                    <div>
                      <h3 className="font-bold text-lg">{collaborator.user.name}</h3>
                      <p className="text-sm text-muted-foreground">@{collaborator.user.username}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Joined {collaborator.joinedAt}
                      </p>
                    </div>
                  </div>
                  {isOwner && (
                    <Button variant="ghost" size="sm">
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  )}
                </div>

                {/* Working Library Card */}
                <div className="border border-border rounded-lg p-4 bg-accent/20">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <FileCode className="w-5 h-5 text-primary" />
                      <h4 className="font-semibold">{collaborator.workingLibrary.name}</h4>
                    </div>
                    <div className="flex items-center gap-2">
                      {getStatusBadge(collaborator.workingLibrary.status)}
                      {getVisibilityBadge(collaborator.workingLibrary.visibility)}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4 mb-4 text-sm">
                    <div>
                      <p className="text-muted-foreground">Version</p>
                      <p className="font-medium">v{collaborator.workingLibrary.version}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Files</p>
                      <p className="font-medium">{collaborator.workingLibrary.files} files</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Last Updated</p>
                      <p className="font-medium">{collaborator.workingLibrary.lastUpdated}</p>
                    </div>
                  </div>

                  {/* Owner Controls */}
                  {isOwner && collaborator.workingLibrary.status === 'ready-for-review' && (
                    <div className="flex gap-2 pt-3 border-t border-border">
                      <Button className="flex-1 gap-2 bg-green-600 hover:bg-green-700">
                        <GitMerge className="w-4 h-4" />
                        {t('wn.merge_changes', 'Merge Changes into Main')}
                      </Button>
                      <Button variant="outline" className="flex-1 gap-2">
                        <Star className="w-4 h-4" />
                        {t('wn.make_main_library', 'Make This Main Library')}
                      </Button>
                      <Button variant="outline" className="gap-2">
                        <Eye className="w-4 h-4" />
                        Publish
                      </Button>
                    </div>
                  )}

                  {/* Collaborator Controls */}
                  {!isOwner && currentUserId === collaborator.user.id && (
                    <div className="flex gap-2 pt-3 border-t border-border">
                      <Button className="flex-1 gap-2">
                        <Upload className="w-4 h-4" />
                        {t('wn.update_library', 'Update Library')}
                      </Button>
                      <Button variant="outline" className="flex-1 gap-2">
                        <CheckCircle className="w-4 h-4" />
                        {t('wn.mark_ready', 'Mark Ready for Review')}
                      </Button>
                    </div>
                  )}

                  {/* View Only */}
                  {!isOwner && currentUserId !== collaborator.user.id && (
                    <div className="pt-3 border-t border-border">
                      <p className="text-sm text-muted-foreground italic">
                        {t('wn.owner_only_visible', 'Only visible to owner and collaborator')}
                      </p>
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
