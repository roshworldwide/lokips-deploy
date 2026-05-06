import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  Settings, 
  Globe, 
  Lock, 
  Edit, 
  Trash2, 
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  Plus,
  Users,
  UserCheck,
  UserX,
  CheckCircle,
  XCircle,
  Clock,
  Upload,
  FileCode,
  Download,
  GitBranch,
  History
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { ROUTE_PATHS } from '@/lib/index';
import { AIToolCard } from '@/components/Cards';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { demoUsers } from '@/data/index';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function ManageProjects() {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
const [liveTools, setLiveTools] = useState<any[]>([]);
  const [offlineTools, setOfflineTools] = useState<any[]>([]);
  const [collaborationRequests, setCollaborationRequests] = useState<any[]>([]);
  const [versionUpdates, setVersionUpdates] = useState<any[]>([]);
  const [myCollaboratedProjects, setMyCollaboratedProjects] = useState<any[]>([]);
  const [deleteDialog, setDeleteDialog] = useState<{ open: boolean; tool: any | null }>({ open: false, tool: null });
  const [moveDialog, setMoveDialog] = useState<{ open: boolean; tool: any | null; direction: 'live' | 'offline' | null }>({
    open: false,
    tool: null,
    direction: null
  });

  // Load tools and collaboration requests from localStorage
  useEffect(() => {
    loadTools();
    loadCollaborationRequests();
    loadVersionUpdates();
    loadMyCollaboratedProjects();
  }, [user]);

  const loadTools = () => {
    const live = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
    const offline = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
    
    // Filter to only show current user's tools
    const userLive = live.filter((t: any) => t.userId === user?.id || t.sellerId === user?.id);
    const userOffline = offline.filter((t: any) => t.userId === user?.id || t.sellerId === user?.id);
    
    setLiveTools(userLive);
    setOfflineTools(userOffline);
};

  // Load all projects where current user is an accepted collaborator (not owner)
  const loadMyCollaboratedProjects = () => {
    if (!user?.id) return;
    try {
      const liveTls = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
      const offlineTls = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
      const allTls = [...liveTls, ...offlineTls];
      const collaborated = allTls.filter((t: any) => {
        // Not my own project
        if (t.userId === user.id || t.sellerId === user.id) return false;
        // I must be in collaborators
        const collabs = t.collaborators || [];
        return collabs.some((c: any) =>
          typeof c === 'string' ? c === user.id : c.userId === user.id
        );
      });
      setMyCollaboratedProjects(collaborated);
    } catch { setMyCollaboratedProjects([]); }
  };

  const loadCollaborationRequests = () => {
    if (!user?.id) return;

    // Read from TOOL data (collaborationRequests array) — the source of truth
    const allLive = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
    const allOffline = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
    const myTools = [...allLive, ...allOffline].filter(
      (t: any) => t.userId === user.id || t.sellerId === user.id
    );

    const pendingRequests: any[] = [];
    for (const t of myTools) {
      if (!t.collaborationRequests) continue;
      for (const req of t.collaborationRequests) {
        if (req.status === 'pending') {
          pendingRequests.push({
            ...req,
            projectId: t.id,
            projectName: t.name,
            fromUserName: req.userName,
            fromUserId: req.userId,
          });
        }
      }
    }

    // Also check notifications for legacy requests
    try {
      const notifications = JSON.parse(localStorage.getItem(`lokips_notifications_${user.id}`) || '[]');
      const notifRequests = notifications.filter((n: any) =>
        n.type === 'collaboration_request' && !n.responded
      );
      for (const n of notifRequests) {
        const alreadyHave = pendingRequests.some(
          (r) => r.userId === (n.userId || n.fromUserId) && r.projectId === (n.projectId || n.toolId)
        );
        if (!alreadyHave) {
          pendingRequests.push({
            id: n.id || ('notif-' + Date.now()),
            userId: n.userId || n.fromUserId,
            userName: n.userName || n.fromUserName,
            userAvatar: n.userAvatar || null,
            message: n.message || '',
            projectId: n.projectId || n.toolId,
            projectName: n.projectName || n.toolName,
            requestedAt: n.createdAt || Date.now(),
            fromUserId: n.userId || n.fromUserId,
            fromUserName: n.userName || n.fromUserName,
            notifId: n.id,
          });
        }
      }
    } catch { /* ignore */ }

    setCollaborationRequests(pendingRequests);
  };

  const handleAcceptCollaboration = (request: any) => {
    if (!user?.id) return;

    const requesterId = request.userId || request.fromUserId;
    const requesterName = request.userName || request.fromUserName || 'user';

    // Update in tool data: set request status and add to collaborators array
    for (const storageKey of ['lokips_user_tools', 'lokips_offline_tools']) {
      const tools = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const toolIdx = tools.findIndex((t: any) => t.id === request.projectId);
      if (toolIdx >= 0) {
        if (!tools[toolIdx].collaborationRequests) tools[toolIdx].collaborationRequests = [];
        const reqIdx = tools[toolIdx].collaborationRequests.findIndex(
          (r: any) => r.userId === requesterId
        );
        if (reqIdx >= 0) {
          tools[toolIdx].collaborationRequests[reqIdx].status = 'accepted';
          tools[toolIdx].collaborationRequests[reqIdx].respondedAt = Date.now();
        }
        // Add to collaborators
        if (!tools[toolIdx].collaborators) tools[toolIdx].collaborators = [];
        const alreadyCollab = tools[toolIdx].collaborators.some(
          (c: any) => (typeof c === 'string' ? c === requesterId : c.userId === requesterId)
        );
        if (!alreadyCollab) {
          tools[toolIdx].collaborators.push({
            userId: requesterId,
            userName: requesterName,
            userAvatar: request.userAvatar || null,
            addedAt: Date.now(),
          });
        }
        localStorage.setItem(storageKey, JSON.stringify(tools));
        break;
      }
    }

    // Mark notification as responded
    const ownerNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${user.id}`) || '[]');
    const updatedOwnerNotifs = ownerNotifs.map((n: any) =>
      (n.type === 'collaboration_request' && (n.userId === requesterId || n.id === request.notifId))
        ? { ...n, responded: true, responseStatus: 'accepted', isRead: true }
        : n
    );
    localStorage.setItem(`lokips_notifications_${user.id}`, JSON.stringify(updatedOwnerNotifs));

    // Notify the requester
    const acceptNotification = {
      id: 'notif-collab-accept-' + Date.now(),
      type: 'collaboration_accepted',
      userId: user.id,
      userName: user.name || 'Publisher',
      publisherName: user.name || 'Publisher',
      userAvatar: user.avatar || null,
      toolId: request.projectId,
      toolName: request.projectName,
      isRead: false,
      createdAt: Date.now(),
    };
    const requesterNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${requesterId}`) || '[]');
    localStorage.setItem(`lokips_notifications_${requesterId}`, JSON.stringify([acceptNotification, ...requesterNotifs]));

    loadTools();
    loadCollaborationRequests();

    const successDiv = document.createElement('div');
    successDiv.className = 'fixed top-4 right-4 z-50 bg-green-500 text-white px-6 py-3 rounded-lg shadow-lg';
    successDiv.innerHTML = `<span>✓ Accepted collaboration from ${requesterName}</span>`;
    document.body.appendChild(successDiv);
    setTimeout(() => successDiv.remove(), 3000);
  };

  const handleRejectCollaboration = (request: any) => {
    if (!user?.id) return;

    const requesterId = request.userId || request.fromUserId;
    const requesterName = request.userName || request.fromUserName || 'user';

    // Update tool data
    for (const storageKey of ['lokips_user_tools', 'lokips_offline_tools']) {
      const tools = JSON.parse(localStorage.getItem(storageKey) || '[]');
      const toolIdx = tools.findIndex((t: any) => t.id === request.projectId);
      if (toolIdx >= 0) {
        if (!tools[toolIdx].collaborationRequests) tools[toolIdx].collaborationRequests = [];
        const reqIdx = tools[toolIdx].collaborationRequests.findIndex(
          (r: any) => r.userId === requesterId
        );
        if (reqIdx >= 0) {
          tools[toolIdx].collaborationRequests[reqIdx].status = 'declined';
          tools[toolIdx].collaborationRequests[reqIdx].respondedAt = Date.now();
        }
        localStorage.setItem(storageKey, JSON.stringify(tools));
        break;
      }
    }

    // Mark notification as responded
    const ownerNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${user.id}`) || '[]');
    const updatedOwnerNotifs = ownerNotifs.map((n: any) =>
      (n.type === 'collaboration_request' && (n.userId === requesterId || n.id === request.notifId))
        ? { ...n, responded: true, responseStatus: 'declined', isRead: true }
        : n
    );
    localStorage.setItem(`lokips_notifications_${user.id}`, JSON.stringify(updatedOwnerNotifs));

    // Notify requester
    const declineNotif = {
      id: 'notif-collab-decline-' + Date.now(),
      type: 'collaboration_declined',
      userId: user.id,
      userName: user.name || 'Publisher',
      publisherName: user.name || 'Publisher',
      toolId: request.projectId,
      toolName: request.projectName,
      isRead: false,
      createdAt: Date.now(),
    };
    const requesterNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${requesterId}`) || '[]');
    localStorage.setItem(`lokips_notifications_${requesterId}`, JSON.stringify([declineNotif, ...requesterNotifs]));

    loadCollaborationRequests();

    const d = document.createElement('div');
    d.className = 'fixed top-4 right-4 z-50 bg-gray-500 text-white px-6 py-3 rounded-lg shadow-lg';
    d.innerHTML = `<span>✕ Declined request from ${requesterName}</span>`;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 3000);
  };

  const handleRemoveCollaborator = (tool: any, collaboratorId: string) => {
    if (!confirm('Are you sure you want to remove this collaborator?')) return;

    // Support both string IDs and {userId} objects
    const collaborators = (tool.collaborators || []).filter((c: any) =>
      typeof c === 'string' ? c !== collaboratorId : c.userId !== collaboratorId
    );
    
    // Update tool in localStorage
    const storageKey = tool.listingType === 'live' ? 'lokips_user_tools' : 'lokips_offline_tools';
    const tools = JSON.parse(localStorage.getItem(storageKey) || '[]');
    const toolIndex = tools.findIndex((t: any) => t.id === tool.id);
    if (toolIndex !== -1) {
      tools[toolIndex].collaborators = collaborators;
      localStorage.setItem(storageKey, JSON.stringify(tools));
    }
    
    // Reload data
    loadTools();
    
    alert('Collaborator removed successfully');
  };

  const handleEdit = (tool: any) => {
    navigate(`/edit-tool/${tool.id}`);
  };

const loadVersionUpdates = () => {
    if (!user?.id) return;

    try {
      const allUpdates = JSON.parse(localStorage.getItem('lokips_version_updates') || '[]');
      // Load tools directly from localStorage (don't rely on stale state)
      const liveTls = JSON.parse(localStorage.getItem('lokips_user_tools') || '[]');
      const offlineTls = JSON.parse(localStorage.getItem('lokips_offline_tools') || '[]');
      const allTls = [...liveTls, ...offlineTls].filter(
        (t: any) => t.userId === user.id || t.sellerId === user.id
      );
      const myToolIds = new Set(allTls.map((t: any) => t.id));
      const myUpdates = allUpdates.filter((u: any) => myToolIds.has(u.toolId));
      setVersionUpdates(myUpdates);
    } catch (error) {
      console.error('Error loading version updates:', error);
      setVersionUpdates([]);
    }
  };

  const handleApproveUpdate = (update: any) => {
    if (!confirm('Are you sure you want to approve this update? This will replace the current version.')) return;

    const allTools = [...liveTools, ...offlineTools];
    const tool = allTools.find(t => t.id === update.toolId);
    if (!tool) { alert('Tool not found'); return; }

    const storageKey = tool.listingType === 'live' ? 'lokips_user_tools' : 'lokips_offline_tools';
    const tools = JSON.parse(localStorage.getItem(storageKey) || '[]');
    const toolIndex = tools.findIndex((t: any) => t.id === tool.id);
    let newVersion = 'new version';

    if (toolIndex !== -1) {
      const currentVersion = tools[toolIndex].version || '1.0.0';
      const versionParts = currentVersion.split('.');
      versionParts[2] = (parseInt(versionParts[2]) + 1).toString();
      newVersion = versionParts.join('.');

      tools[toolIndex].version = newVersion;
      tools[toolIndex].lastUpdated = new Date().toISOString();
      tools[toolIndex].lastUpdatedBy = update.uploadedBy;

      if (!tools[toolIndex].versionHistory) tools[toolIndex].versionHistory = [];
      tools[toolIndex].versionHistory.push({
        version: newVersion,
        date: new Date().toISOString(),
        uploadedBy: update.uploadedBy,
        uploadedByName: update.uploadedByName,
        fileName: update.fileName,
        fileSize: update.fileSize,
        description: update.description,
      });
      localStorage.setItem(storageKey, JSON.stringify(tools));
    }

    // Mark update as approved
    const updatesJson = localStorage.getItem('lokips_version_updates');
    if (updatesJson) {
      const allUpdates = JSON.parse(updatesJson);
      const updatedList = allUpdates.map((u: any) =>
        u.id === update.id ? { ...u, status: 'approved', approvedAt: new Date().toISOString() } : u
      );
      localStorage.setItem('lokips_version_updates', JSON.stringify(updatedList));
    }

    // Notify collaborator who uploaded
    if (update.uploadedBy && user?.id) {
      const approveNotif = {
        id: 'notif-update-approved-' + Date.now(),
        type: 'collaboration_update_approved',
        userId: user.id,
        userName: user.name || 'Publisher',
        publisherName: user.name || 'Publisher',
        toolId: update.toolId,
        toolName: update.toolName || tool?.name || 'your project',
        fileName: update.fileName,
        newVersion,
        isRead: false,
        createdAt: Date.now(),
      };
      const collabNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${update.uploadedBy}`) || '[]');
      localStorage.setItem(`lokips_notifications_${update.uploadedBy}`, JSON.stringify([approveNotif, ...collabNotifs]));
    }

    loadTools();
    loadVersionUpdates();
    alert('Update approved! Version updated to ' + newVersion);
  };

  const handleRejectUpdate = (update: any) => {
    if (!confirm('Are you sure you want to reject this update?')) return;

    const allTools = [...liveTools, ...offlineTools];
    const tool = allTools.find(t => t.id === update.toolId);

    const updatesJson = localStorage.getItem('lokips_version_updates');
    if (updatesJson) {
      const allUpdates = JSON.parse(updatesJson);
      const updatedList = allUpdates.map((u: any) =>
        u.id === update.id ? { ...u, status: 'rejected', rejectedAt: new Date().toISOString() } : u
      );
      localStorage.setItem('lokips_version_updates', JSON.stringify(updatedList));
    }

    // Notify collaborator
    if (update.uploadedBy && user?.id) {
      const rejectNotif = {
        id: 'notif-update-rejected-' + Date.now(),
        type: 'collaboration_update_rejected',
        userId: user.id,
        userName: user.name || 'Publisher',
        publisherName: user.name || 'Publisher',
        toolId: update.toolId,
        toolName: update.toolName || tool?.name || 'your project',
        fileName: update.fileName,
        isRead: false,
        createdAt: Date.now(),
      };
      const collabNotifs = JSON.parse(localStorage.getItem(`lokips_notifications_${update.uploadedBy}`) || '[]');
      localStorage.setItem(`lokips_notifications_${update.uploadedBy}`, JSON.stringify([rejectNotif, ...collabNotifs]));
    }

    loadVersionUpdates();
    alert('Update rejected');
  };

  const handleDelete = (tool: any) => {
    setDeleteDialog({ open: true, tool });
  };

  const confirmDelete = () => {
    if (!deleteDialog.tool) return;

    const tool = deleteDialog.tool;
    const isLive = tool.listingType === 'live';
    const storageKey = isLive ? 'lokips_user_tools' : 'lokips_offline_tools';

    // Remove from primary storage key
    const tools = JSON.parse(localStorage.getItem(storageKey) || '[]');
    const updated = tools.filter((t: any) => t.id !== tool.id);
    localStorage.setItem(storageKey, JSON.stringify(updated));

    // Also remove from lokips_tools (legacy / merged key) if present
    try {
      const legacyTools = JSON.parse(localStorage.getItem('lokips_tools') || '[]');
      const legacyUpdated = legacyTools.filter((t: any) => t.id !== tool.id);
      localStorage.setItem('lokips_tools', JSON.stringify(legacyUpdated));
    } catch { /* ignore */ }

    // Also clean up fingerprints for deleted tool
    try {
      const fps = JSON.parse(localStorage.getItem('lokips_file_fingerprints') || '[]');
      const fpsUpdated = fps.filter((f: any) => f.toolId !== tool.id);
      localStorage.setItem('lokips_file_fingerprints', JSON.stringify(fpsUpdated));
    } catch { /* ignore */ }

    // Notify all listeners (Web Network page, profile page, etc.) that a tool was deleted
    window.dispatchEvent(new CustomEvent('tool-deleted', { detail: { toolId: tool.id } }));

    loadTools();
    setDeleteDialog({ open: false, tool: null });
  };

  const handleMove = (tool: any, direction: 'live' | 'offline') => {
    setMoveDialog({ open: true, tool, direction });
  };

  const confirmMove = () => {
    if (!moveDialog.tool || !moveDialog.direction) return;

    const tool = moveDialog.tool;
    const fromKey = tool.listingType === 'live' ? 'lokips_user_tools' : 'lokips_offline_tools';
    const toKey = moveDialog.direction === 'live' ? 'lokips_user_tools' : 'lokips_offline_tools';

    // Remove from source
    const fromTools = JSON.parse(localStorage.getItem(fromKey) || '[]');
    const updatedFrom = fromTools.filter((t: any) => t.id !== tool.id);
    localStorage.setItem(fromKey, JSON.stringify(updatedFrom));

    // Add to destination with updated listingType
    const toTools = JSON.parse(localStorage.getItem(toKey) || '[]');
    const updatedTool = { ...tool, listingType: moveDialog.direction };
    toTools.push(updatedTool);
    localStorage.setItem(toKey, JSON.stringify(toTools));

    loadTools();
    setMoveDialog({ open: false, tool: null, direction: null });
  };

  const handleView = (toolId: string) => {
    navigate(`${ROUTE_PATHS.AI_NETWORK}/${toolId}`);
  };

  // Removed custom ToolCard - now using AIToolCard from Cards.tsx

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <Lock className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
            <h2 className="text-xl font-semibold mb-2">Authentication Required</h2>
            <p className="text-muted-foreground mb-4">
              Please log in to manage your projects
            </p>
            <Button onClick={() => navigate(ROUTE_PATHS.AUTH)}>
              Log In
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-background/80 backdrop-blur-sm border-b border-border">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              {/* Back Button */}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigate(-1)}
                className="rounded-full"
                title="Go back"
              >
                <ArrowLeft className="w-5 h-5" />
              </Button>
              <div>
                <h1 className="text-2xl font-bold flex items-center gap-2">
                  <Settings className="w-6 h-6" />
                  Manage Projects
                </h1>
                <p className="text-muted-foreground">
                  Manage your published tools and projects
                </p>
              </div>
            </div>
            <Button onClick={() => navigate(ROUTE_PATHS.PUBLISH)}>
              <Plus className="w-4 h-4 mr-2" />
              New Project
            </Button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="container mx-auto px-4 py-8">
        <Tabs defaultValue="live" className="w-full">
          <TabsList className="inline-flex h-12 items-center justify-center rounded-full bg-muted p-1 text-muted-foreground w-full max-w-3xl">
            <TabsTrigger value="live" className="inline-flex items-center justify-center whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm gap-2">
              <Globe className="w-4 h-4" />
              Web Network ({liveTools.length})
            </TabsTrigger>
            <TabsTrigger value="offline" className="inline-flex items-center justify-center whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm gap-2">
              <Lock className="w-4 h-4" />
              Offline ({offlineTools.length})
            </TabsTrigger>
<TabsTrigger value="collaboration" className="inline-flex items-center justify-center whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm gap-2">
              <Users className="w-4 h-4" />
              Requests ({collaborationRequests.length})
            </TabsTrigger>
            <TabsTrigger value="versions" className="inline-flex items-center justify-center whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm gap-2">
              <GitBranch className="w-4 h-4" />
              Updates ({versionUpdates.filter(u => u.status === 'pending').length})
            </TabsTrigger>
            <TabsTrigger value="my-collabs" className="inline-flex items-center justify-center whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm gap-2">
              <UserCheck className="w-4 h-4" />
              My Collabs ({myCollaboratedProjects.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="live" className="mt-6">
            {liveTools.length > 0 ? (
              <div className="space-y-6">
                {liveTools.map((tool) => (
                  <Card key={tool.id}>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <h3 className="text-xl font-bold mb-2">{tool.name}</h3>
                          <p className="text-sm text-muted-foreground line-clamp-2">{tool.description}</p>
                          <div className="flex items-center gap-4 mt-3">
                            <Badge variant="outline">{tool.category}</Badge>
                            <span className="text-sm text-muted-foreground">
                              {tool.likesCount || 0} likes • {tool.commentsCount || 0} comments
                            </span>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleEdit(tool)}
                          >
                            <Edit className="w-4 h-4 mr-2" />
                            Edit
                          </Button>
<Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/tool/${tool.id}`)}
                          >
                            <Eye className="w-4 h-4 mr-2" />
                            View
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleMove(tool, 'offline')}
                          >
                            <EyeOff className="w-4 h-4 mr-2" />
                            Make Private
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDelete(tool)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {/* Collaborators Section */}
                      {tool.collaborators && tool.collaborators.length > 0 && (
                        <div className="border-t pt-4">
                          <h4 className="font-semibold mb-3 flex items-center gap-2">
                            <Users className="w-4 h-4" />
                            Collaborators ({tool.collaborators.length})
                          </h4>
                          <div className="space-y-2">
                            {tool.collaborators.map((entry: any) => {
                              // Support both string IDs and {userId, userName, userAvatar} objects
                              const collabId = typeof entry === 'string' ? entry : entry.userId;
                              const collabNameFallback = typeof entry === 'string' ? null : entry.userName;
                              const collabAvatarFallback = typeof entry === 'string' ? null : entry.userAvatar;

                              let userData = demoUsers.find(u => u.id === collabId);
                              if (!userData) {
                                try {
                                  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
                                  userData = allUsers.find((u: any) => u.id === collabId);
                                } catch { /* ignore */ }
                              }

                              const displayName = userData?.name || collabNameFallback || 'Unknown User';
                              const displayAvatar = userData?.avatar || collabAvatarFallback || undefined;
                              const displayUsername = (userData as any)?.username || collabId;

                              return (
                                <div key={collabId} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                                  <div className="flex items-center gap-3">
                                    <Avatar className="w-8 h-8">
                                      <AvatarImage src={displayAvatar} />
                                      <AvatarFallback>
                                        {displayName.charAt(0).toUpperCase()}
                                      </AvatarFallback>
                                    </Avatar>
                                    <div>
                                      <p className="font-medium text-sm">{displayName}</p>
                                      <p className="text-xs text-muted-foreground">@{displayUsername}</p>
                                    </div>
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleRemoveCollaborator(tool, collabId)}
                                    className="text-destructive hover:text-destructive"
                                  >
                                    <UserX className="w-4 h-4 mr-1" />
                                    Remove
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="pt-6 text-center">
                  <Globe className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                  <h3 className="text-lg font-semibold mb-2">No Live Projects</h3>
                  <p className="text-muted-foreground mb-4">
                    You haven't published any projects to Web Network yet
                  </p>
                  <Button onClick={() => navigate(ROUTE_PATHS.PUBLISH)}>
                    <Plus className="w-4 h-4 mr-2" />
                    Publish Your First Project
                  </Button>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="offline" className="mt-6">
            {offlineTools.length > 0 ? (
              <div className="space-y-6">
                {offlineTools.map((tool) => (
                  <Card key={tool.id}>
                    <CardHeader>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <h3 className="text-xl font-bold mb-2">{tool.name}</h3>
                          <p className="text-sm text-muted-foreground line-clamp-2">{tool.description}</p>
                          <div className="flex items-center gap-4 mt-3">
                            <Badge variant="outline">{tool.category}</Badge>
                            <Badge variant="secondary">Private</Badge>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleEdit(tool)}
                          >
                            <Edit className="w-4 h-4 mr-2" />
                            Edit
                          </Button>
<Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/tool/${tool.id}`)}
                          >
                            <Eye className="w-4 h-4 mr-2" />
                            View
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleMove(tool, 'live')}
                          >
                            <Globe className="w-4 h-4 mr-2" />
                            Publish
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDelete(tool)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {/* Collaborators Section */}
                      {tool.collaborators && tool.collaborators.length > 0 && (
                        <div className="border-t pt-4">
                          <h4 className="font-semibold mb-3 flex items-center gap-2">
                            <Users className="w-4 h-4" />
                            Collaborators ({tool.collaborators.length})
                          </h4>
                          <div className="space-y-2">
                            {tool.collaborators.map((entry: any) => {
                              const collabId = typeof entry === 'string' ? entry : entry.userId;
                              const collabNameFallback = typeof entry === 'string' ? null : entry.userName;
                              const collabAvatarFallback = typeof entry === 'string' ? null : entry.userAvatar;

                              let userData = demoUsers.find(u => u.id === collabId);
                              if (!userData) {
                                try {
                                  const allUsers = JSON.parse(localStorage.getItem('lokips_all_users') || '[]');
                                  userData = allUsers.find((u: any) => u.id === collabId);
                                } catch { /* ignore */ }
                              }

                              const displayName = userData?.name || collabNameFallback || 'Unknown User';
                              const displayAvatar = userData?.avatar || collabAvatarFallback || undefined;
                              const displayUsername = (userData as any)?.username || collabId;

                              return (
                                <div key={collabId} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                                  <div className="flex items-center gap-3">
                                    <Avatar className="w-8 h-8">
                                      <AvatarImage src={displayAvatar} />
                                      <AvatarFallback>
                                        {displayName.charAt(0).toUpperCase()}
                                      </AvatarFallback>
                                    </Avatar>
                                    <div>
                                      <p className="font-medium text-sm">{displayName}</p>
                                      <p className="text-xs text-muted-foreground">@{displayUsername}</p>
                                    </div>
                                  </div>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleRemoveCollaborator(tool, collabId)}
                                    className="text-destructive hover:text-destructive"
                                  >
                                    <UserX className="w-4 h-4 mr-1" />
                                    Remove
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="pt-6 text-center">
                  <Lock className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                  <h3 className="text-lg font-semibold mb-2">No Offline Projects</h3>
                  <p className="text-muted-foreground mb-4">
                    You haven't saved any projects to your profile yet
                  </p>
                  <Button onClick={() => navigate(ROUTE_PATHS.PUBLISH)}>
                    <Plus className="w-4 h-4 mr-2" />
                    Create Private Project
                  </Button>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Collaboration Requests Tab */}
          <TabsContent value="collaboration" className="mt-6">
            {collaborationRequests.length > 0 ? (
              <div className="space-y-4">
                {collaborationRequests.map((request) => (
                  <Card key={request.id}>
                    <CardContent className="pt-6">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-4 flex-1">
                          <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 overflow-hidden">
                            {(request.userAvatar || request.fromUserAvatar) ? (
                              <img src={request.userAvatar || request.fromUserAvatar} alt="" className="w-full h-full object-cover rounded-full" />
                            ) : (
                              <Users className="w-6 h-6 text-primary" />
                            )}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <h3 className="font-semibold">{request.userName || request.fromUserName || 'Unknown User'}</h3>
                              <Badge variant="outline" className="text-xs">
                                <Clock className="w-3 h-3 mr-1" />
                                {new Date(request.requestedAt || request.timestamp || Date.now()).toLocaleDateString()}
                              </Badge>
                            </div>
                            <p className="text-sm text-muted-foreground mb-2">
                              {request.message || `Wants to collaborate on "${request.projectName}"`}
                            </p>
                            <div className="flex items-center gap-2 text-sm">
                              <span className="text-muted-foreground">Project:</span>
                              <button
                                onClick={() => navigate(`${ROUTE_PATHS.AI_NETWORK}/${request.projectId}`)}
                                className="font-medium text-primary hover:underline cursor-pointer"
                              >
                                {request.projectName}
                              </button>
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => handleAcceptCollaboration(request)}
                            className="gap-2"
                          >
                            <CheckCircle className="w-4 h-4" />
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRejectCollaboration(request)}
                            className="gap-2"
                          >
                            <XCircle className="w-4 h-4" />
                            Reject
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card>
                <CardContent className="pt-6 text-center">
                  <Users className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                  <h3 className="text-lg font-semibold mb-2">No Pending Requests</h3>
                  <p className="text-muted-foreground">
                    You don't have any collaboration requests at the moment
                  </p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Version Control Tab */}
          <TabsContent value="versions" className="mt-6">
            {versionUpdates.filter(u => u.status === 'pending').length > 0 ? (
              <div className="space-y-4">
                {versionUpdates
                  .filter(u => u.status === 'pending')
                  .map((update) => {
                    // Find the tool
                    const allTools = [...liveTools, ...offlineTools];
                    const tool = allTools.find(t => t.id === update.toolId);
                    
                    return (
                      <Card key={update.id}>
                        <CardContent className="pt-6">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex items-start gap-4 flex-1">
                              <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                                <FileCode className="w-6 h-6 text-primary" />
                              </div>
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1">
                                  <h3 className="font-semibold">{update.uploadedByName || 'Unknown User'}</h3>
                                  <Badge variant="outline" className="text-xs">
                                    <Clock className="w-3 h-3 mr-1" />
                                    {new Date(update.uploadedAt).toLocaleDateString()}
                                  </Badge>
                                </div>
                                <p className="text-sm text-muted-foreground mb-2">
                                  Uploaded new version for <span className="font-medium">{tool?.name || 'Unknown Tool'}</span>
                                </p>
                                <div className="space-y-1 text-sm">
                                  <div className="flex items-center gap-2">
                                    <FileCode className="w-4 h-4 text-muted-foreground" />
                                    <span className="font-medium">{update.fileName}</span>
                                    <span className="text-muted-foreground">({update.fileSize})</span>
                                  </div>
                                  {update.description && (
                                    <p className="text-muted-foreground mt-2">
                                      <strong>Description:</strong> {update.description}
                                    </p>
                                  )}
                                  {tool?.version && (
                                    <p className="text-muted-foreground">
                                      <strong>Current Version:</strong> {tool.version}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex gap-2 flex-shrink-0">
                              <Button
                                size="sm"
                                variant="default"
                                onClick={() => handleApproveUpdate(update)}
                                className="gap-2"
                              >
                                <CheckCircle className="w-4 h-4" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleRejectUpdate(update)}
                                className="gap-2"
                              >
                                <XCircle className="w-4 h-4" />
                                Reject
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
              </div>
            ) : (
              <Card>
                <CardContent className="pt-6 text-center">
                  <GitBranch className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                  <h3 className="text-lg font-semibold mb-2">No Pending Updates</h3>
                  <p className="text-muted-foreground">
                    You don't have any version updates waiting for approval
                  </p>
                </CardContent>
              </Card>
            )}

            {/* Version History Section */}
            {versionUpdates.filter(u => u.status !== 'pending').length > 0 && (
              <div className="mt-8">
                <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                  <History className="w-5 h-5" />
                  Version History
                </h3>
                <div className="space-y-3">
                  {versionUpdates
                    .filter(u => u.status !== 'pending')
                    .sort((a, b) => new Date(b.approvedAt || b.rejectedAt || 0).getTime() - new Date(a.approvedAt || a.rejectedAt || 0).getTime())
                    .map((update) => {
                      const allTools = [...liveTools, ...offlineTools];
                      const tool = allTools.find(t => t.id === update.toolId);
                      
                      return (
                        <Card key={update.id} className="bg-muted/30">
                          <CardContent className="pt-4">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <Badge variant={update.status === 'approved' ? 'default' : 'secondary'}>
                                  {update.status === 'approved' ? 'Approved' : 'Rejected'}
                                </Badge>
                                <span className="text-sm font-medium">{tool?.name}</span>
                                <span className="text-sm text-muted-foreground">by {update.uploadedByName}</span>
                              </div>
                              <span className="text-xs text-muted-foreground">
                                {new Date(update.approvedAt || update.rejectedAt).toLocaleDateString()}
                              </span>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                </div>
              </div>
            )}
          </TabsContent>

          {/* My Collaboration Tasks Tab */}
          <TabsContent value="my-collabs" className="mt-6">
            {myCollaboratedProjects.length > 0 ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">Projects you are collaborating on:</p>
                {myCollaboratedProjects.map((tool) => {
                  // Get current user's uploads for this tool
                  const myUploads = (() => {
                    try {
                      const all = JSON.parse(localStorage.getItem('lokips_version_updates') || '[]');
                      return all.filter((u: any) => u.toolId === tool.id && u.uploadedBy === user?.id);
                    } catch { return []; }
                  })();
                  const hasPendingUpload = myUploads.some((u: any) => u.status === 'pending');

                  return (
                    <Card key={tool.id}>
                      <CardHeader>
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1">
                            <h3 className="text-xl font-bold mb-1">{tool.name}</h3>
                            <p className="text-sm text-muted-foreground line-clamp-2 mb-2">{tool.description}</p>
                            <div className="flex items-center gap-2">
                              <Badge variant="outline">{tool.category}</Badge>
                              <Badge variant="secondary" className="flex items-center gap-1">
                                <UserCheck className="w-3 h-3" />
                                Collaborator
                              </Badge>
                            </div>
                          </div>
                          <div className="flex gap-2">
<Button
                              size="sm"
                              variant="outline"
                              onClick={() => navigate(`/tool/${tool.id}`)}
                            >
                              <Eye className="w-4 h-4 mr-1" />
                              View
                            </Button>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        {/* My uploads for this project */}
                        {myUploads.length > 0 && (
                          <div className="border-t pt-4">
                            <h4 className="font-semibold mb-3 flex items-center gap-2 text-sm">
                              <Upload className="w-4 h-4" />
                              My Uploads ({myUploads.length})
                            </h4>
                            <div className="space-y-2">
                              {myUploads.map((upd: any) => (
                                <div key={upd.id} className="flex items-center justify-between p-2 bg-muted/50 rounded-lg text-sm">
                                  <div className="flex items-center gap-2">
                                    <FileCode className="w-4 h-4 text-muted-foreground" />
                                    <span className="font-medium">{upd.fileName}</span>
                                    <span className="text-muted-foreground text-xs">({upd.fileSize})</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Badge variant={upd.status === 'approved' ? 'default' : upd.status === 'rejected' ? 'secondary' : 'outline'} className="text-xs">
                                      {upd.status === 'approved' ? '✓ Approved' : upd.status === 'rejected' ? '✗ Rejected' : '⏳ Pending Review'}
                                    </Badge>
                                    <span className="text-xs text-muted-foreground">{new Date(upd.uploadedAt).toLocaleDateString()}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {myUploads.length === 0 && (
                          <div className="border-t pt-4 text-sm text-muted-foreground flex items-center gap-2">
                            <Upload className="w-4 h-4" />
                            No uploads yet — go to the project page to upload your version.
                            {hasPendingUpload && <span className="text-yellow-600 font-medium ml-1">(Upload pending review)</span>}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <CardContent className="pt-6 text-center">
                  <UserCheck className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
                  <h3 className="text-lg font-semibold mb-2">No Collaboration Tasks</h3>
                  <p className="text-muted-foreground mb-4">
                    You haven't been accepted as a collaborator on any project yet.
                  </p>
                  <Button variant="outline" onClick={() => navigate(ROUTE_PATHS.AI_NETWORK)}>
                    Explore Projects
                  </Button>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialog.open} onOpenChange={(open) => setDeleteDialog({ open, tool: null })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Project?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{deleteDialog.tool?.name}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Move Confirmation Dialog */}
      <AlertDialog open={moveDialog.open} onOpenChange={(open) => setMoveDialog({ open, tool: null, direction: null })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {moveDialog.direction === 'live' ? 'Make Project Live?' : 'Make Project Offline?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {moveDialog.direction === 'live' ? (
                <>
                  This will make "{moveDialog.tool?.name}" visible to all users on Web Network. 
                  Make sure you've added all required information (keywords, pricing, contact info).
                </>
              ) : (
                <>
                  This will hide "{moveDialog.tool?.name}" from Web Network. 
                  Only your followers will be able to see it on your profile.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmMove}>
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
