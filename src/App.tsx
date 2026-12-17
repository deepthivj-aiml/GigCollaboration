import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type { OwnProfile, PublicProfile } from './lib/profile-validation.ts';
import type { PublicIdea } from './lib/domain-constants.ts';
import { CollaboratorDirectory } from './components/CollaboratorDirectory.tsx';
import { ProfileForm } from './components/ProfileForm.tsx';
import { PublicProfileView } from './components/PublicProfileView.tsx';
import { ExploreIdeas } from './components/ExploreIdeas.tsx';
import { IdeaForm } from './components/IdeaForm.tsx';
import { IdeaDetailView } from './components/IdeaDetailView.tsx';
import { RequestsInbox } from './components/RequestsInbox.tsx';
import { ProjectsList } from './components/ProjectsList.tsx';
import { ProjectWorkspaceView } from './components/ProjectWorkspaceView.tsx';
import { PublishProjectView } from './components/PublishProjectView.tsx';
import { PublishedDetail, PublishedList } from './components/PublishedShowcase.tsx';
import { AdminModerationView } from './components/AdminModerationView.tsx';
import { FormAgentProvider } from './components/PageFormAgent.tsx';

type Route =
  | { view: 'explore' }
  | { view: 'collaborators' }
  | { view: 'idea-new' }
  | { view: 'idea-detail'; id: string }
  | { view: 'idea-edit'; id: string }
  | { view: 'requests' }
  | { view: 'projects' }
  | { view: 'workspace'; id: string }
  | { view: 'publish-draft'; id: string }
  | { view: 'published-list' }
  | { view: 'published-detail'; id: string }
  | { view: 'profile' }
  | { view: 'public-profile'; id: string }
  | { view: 'admin' };

function parseHash(): Route {
  const hash = window.location.hash || '#/';
  if (hash === '#/collaborators') return { view: 'collaborators' };
  if (hash === '#/ideas/new') return { view: 'idea-new' };
  if (hash === '#/requests') return { view: 'requests' };
  if (hash === '#/projects') return { view: 'projects' };
  if (hash === '#/published') return { view: 'published-list' };
  if (hash === '#/profile') return { view: 'profile' };
  if (hash === '#/admin') return { view: 'admin' };

  let match = hash.match(/^#\/ideas\/([^/]+)\/edit$/);
  if (match) return { view: 'idea-edit', id: decodeURIComponent(match[1]) };

  match = hash.match(/^#\/ideas\/([^/]+)$/);
  if (match) return { view: 'idea-detail', id: decodeURIComponent(match[1]) };

  match = hash.match(/^#\/projects\/([^/]+)\/publish$/);
  if (match) return { view: 'publish-draft', id: decodeURIComponent(match[1]) };

  match = hash.match(/^#\/projects\/([^/]+)$/);
  if (match) return { view: 'workspace', id: decodeURIComponent(match[1]) };

  match = hash.match(/^#\/published\/([^/]+)$/);
  if (match) return { view: 'published-detail', id: decodeURIComponent(match[1]) };

  match = hash.match(/^#\/u\/([^/]+)$/);
  if (match) return { view: 'public-profile', id: decodeURIComponent(match[1]) };

  return { view: 'explore' };
}

function SignInGate({
  title,
  description,
  signingIn,
  onSignIn,
}: {
  title: string;
  description: string;
  signingIn: boolean;
  onSignIn: () => void;
}) {
  return (
    <div className="max-w-xl mx-auto rounded-xl border border-stone-200 bg-white p-8 sm:p-10 text-center space-y-5">
      <h1 className="font-serif text-3xl font-semibold text-stone-900">{title}</h1>
      <p className="text-sm text-stone-600 leading-relaxed">{description}</p>
      <button
        type="button"
        onClick={onSignIn}
        disabled={signingIn}
        className="rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-50"
      >
        {signingIn ? 'Signing in...' : 'Continue with Google'}
      </button>
    </div>
  );
}

function BlockedUsersPanel() {
  const [blocks, setBlocks] = useState<
    Array<{ id: string; blockedUser: PublicProfile; createdAt: string }>
  >([]);
  const [loading, setLoading] = useState(true);

  const loadBlocks = async () => {
    setLoading(true);
    const res = await authFetch('/api/blocks');
    if (res.ok) {
      const data = await res.json();
      setBlocks(data.blocks ?? []);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadBlocks();
  }, []);

  const handleUnblock = async (userId: string) => {
    const res = await authFetch(`/api/blocks/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadBlocks();
    }
  };

  if (loading || blocks.length === 0) return null;

  return (
    <section className="max-w-3xl mx-auto mt-8 rounded-xl border border-stone-200 bg-white p-6 space-y-4">
      <h2 className="font-serif text-xl font-semibold text-stone-900">Blocked Accounts</h2>
      <p className="text-xs text-stone-500">
        Blocked collaborators cannot view your ideas or send collaboration requests.
      </p>
      <ul className="divide-y divide-stone-100">
        {blocks.map((item) => (
          <li key={item.id} className="py-3 flex items-center justify-between gap-4 text-sm">
            <span className="font-medium text-stone-800">{item.blockedUser.displayName}</span>
            <button
              type="button"
              onClick={() => handleUnblock(item.blockedUser.id)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              Unblock
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function EditIdeaLoader({
  ideaId,
  onCancel,
  onSaved,
}: {
  ideaId: string;
  onCancel: () => void;
  onSaved: (idea: PublicIdea) => void;
}) {
  const [idea, setIdea] = useState<PublicIdea | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch(`/api/ideas/${encodeURIComponent(ideaId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Could not load idea for editing.');
        return res.json();
      })
      .then((data) => setIdea(data.idea))
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : 'Unable to load idea.'),
      )
      .finally(() => setLoading(false));
  }, [ideaId]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto rounded-xl border border-stone-200 bg-white p-8 h-64 animate-pulse" />
    );
  }
  if (error || !idea) {
    return (
      <div className="max-w-3xl mx-auto rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        {error ?? 'Idea not found.'}
      </div>
    );
  }
  return <IdeaForm existingIdea={idea} onCancel={onCancel} onSaved={onSaved} />;
}

export default function App() {
  const [route, setRoute] = useState<Route>(() => parseHash());
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const navigate = (nextHash: string) => {
    window.location.hash = nextHash;
    setRoute(parseHash());
  };

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const loadCurrentProfile = async () => {
    const res = await authFetch('/api/me');
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Could not load your profile.');
    }
    const data = await res.json();
    const loaded: OwnProfile = data.profile;
    setProfile(loaded);
    if (!loaded.onboardingCompleted) {
      navigate('#/profile');
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthError(null);
      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        await loadCurrentProfile();
      } catch (err: unknown) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to verify your session.',
        );
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in could not be completed.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    await logOut();
    setProfile(null);
    navigate('#/');
  };

  const handleSaveProfile = async (payload: {
    displayName: string;
    headline: string;
    bio: string;
    skills: string[];
    interests: string[];
    githubUrl: string;
    portfolioUrl: string;
    orcidId: string;
    weeklyHours: number;
    resume?:
      | { fileName: string; mimeType: string; base64Data: string }
      | { clear: true }
      | null;
  }) => {
    const res = await authFetch('/api/me', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        errors: data.errors as Record<string, string> | undefined,
        message: data.error || 'Could not save profile.',
      };
    }

    setProfile(data.profile);
    return { ok: true };
  };

  const navLinkClass = (active: boolean) =>
    `whitespace-nowrap shrink-0 transition-colors hover:text-stone-900 ${
      active
        ? 'text-stone-900 underline underline-offset-8 decoration-2 decoration-blue-800'
        : ''
    }`;

  return (
    <FormAgentProvider
      isSignedIn={Boolean(profile)}
      currentUser={profile}
      onSignIn={handleSignIn}
      onNavigate={navigate}
    >
      <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              navigate('#/');
            }}
            className="font-serif text-xl font-semibold tracking-tight text-stone-900 whitespace-nowrap shrink-0"
          >
            Colloquium
          </a>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-5 sm:gap-6 text-sm font-medium text-stone-600 overflow-x-auto"
          >
            <a
              href="#/"
              onClick={(e) => {
                e.preventDefault();
                navigate('#/');
              }}
              className={navLinkClass(
                route.view === 'explore' ||
                  route.view === 'collaborators' ||
                  route.view === 'idea-detail',
              )}
            >
              Explore
            </a>
            <a
              href="#/ideas/new"
              onClick={(e) => {
                e.preventDefault();
                navigate('#/ideas/new');
              }}
              className={navLinkClass(route.view === 'idea-new' || route.view === 'idea-edit')}
            >
              Post Idea
            </a>
            <a
              href="#/requests"
              onClick={(e) => {
                e.preventDefault();
                navigate('#/requests');
              }}
              className={navLinkClass(route.view === 'requests')}
            >
              Requests
            </a>
            <a
              href="#/projects"
              onClick={(e) => {
                e.preventDefault();
                navigate('#/projects');
              }}
              className={navLinkClass(
                route.view === 'projects' ||
                  route.view === 'workspace' ||
                  route.view === 'publish-draft',
              )}
            >
              Projects
            </a>
            <a
              href="#/published"
              onClick={(e) => {
                e.preventDefault();
                navigate('#/published');
              }}
              className={navLinkClass(
                route.view === 'published-list' || route.view === 'published-detail',
              )}
            >
              Published
            </a>
            {profile?.role === 'admin' && (
              <a
                href="#/admin"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('#/admin');
                }}
                className={navLinkClass(route.view === 'admin')}
              >
                Moderation
              </a>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!authReady ? (
              <span className="text-xs text-stone-400 whitespace-nowrap shrink-0">
                Checking...
              </span>
            ) : profile ? (
              <>
                <a
                  href="#/profile"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate('#/profile');
                  }}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    route.view === 'profile'
                      ? 'text-blue-800 underline underline-offset-4'
                      : 'text-stone-700 hover:text-stone-900'
                  }`}
                >
                  My Profile
                </a>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 whitespace-nowrap shrink-0 transition-colors"
                >
                  Sign out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
              >
                {signingIn ? 'Signing in...' : 'Sign in'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10">
        {authError && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {authError}
          </div>
        )}

        {profile && !profile.onboardingCompleted && route.view !== 'profile' && (
          <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-950">
            <span>
              Complete your profile with your skills and availability to collaborate smoothly.
            </span>
            <button
              type="button"
              onClick={() => navigate('#/profile')}
              className="rounded-md bg-amber-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-amber-950 whitespace-nowrap shrink-0"
            >
              Finish setup
            </button>
          </div>
        )}

        {route.view === 'explore' && (
          <ExploreIdeas
            currentUser={profile}
            onSignIn={handleSignIn}
            onPostIdea={() => navigate('#/ideas/new')}
            onOpenIdea={(id) => navigate(`#/ideas/${encodeURIComponent(id)}`)}
            onOpenCollaborators={() => navigate('#/collaborators')}
            onSelectProfile={(id) => navigate(`#/u/${encodeURIComponent(id)}`)}
          />
        )}

        {route.view === 'collaborators' && (
          <CollaboratorDirectory
            currentUser={profile}
            onSignIn={handleSignIn}
            onOpenOwnProfile={() => navigate('#/profile')}
            onSelectProfile={(id) => navigate(`#/u/${encodeURIComponent(id)}`)}
          />
        )}

        {route.view === 'idea-new' &&
          (!authReady ? null : !profile ? (
            <SignInGate
              title="Post a project or research idea"
              description="Sign in with Google to publish your idea, list needed roles, and review incoming collaborator requests."
              signingIn={signingIn}
              onSignIn={handleSignIn}
            />
          ) : (
            <IdeaForm
              onCancel={() => navigate('#/')}
              onSaved={(idea) => navigate(`#/ideas/${encodeURIComponent(idea.id)}`)}
            />
          ))}

        {route.view === 'idea-edit' &&
          (!authReady ? null : !profile ? (
            <SignInGate
              title="Sign in to edit idea"
              description="Sign in with your project owner account to modify idea details."
              signingIn={signingIn}
              onSignIn={handleSignIn}
            />
          ) : (
            <EditIdeaLoader
              ideaId={route.id}
              onCancel={() => navigate(`#/ideas/${encodeURIComponent(route.id)}`)}
              onSaved={(idea) => navigate(`#/ideas/${encodeURIComponent(idea.id)}`)}
            />
          ))}

        {route.view === 'idea-detail' && (
          <IdeaDetailView
            ideaId={route.id}
            currentUser={profile}
            onSignIn={handleSignIn}
            onBack={() => navigate('#/')}
            onEditIdea={(idea) => navigate(`#/ideas/${encodeURIComponent(idea.id)}/edit`)}
            onOpenWorkspace={(id) => navigate(`#/projects/${encodeURIComponent(id)}`)}
            onSelectProfile={(id) => navigate(`#/u/${encodeURIComponent(id)}`)}
          />
        )}

        {route.view === 'requests' &&
          (!authReady ? null : !profile ? (
            <SignInGate
              title="Collaboration Requests"
              description="Sign in to review requests on your ideas and check updates on your applications."
              signingIn={signingIn}
              onSignIn={handleSignIn}
            />
          ) : (
            <RequestsInbox
              onOpenIdea={(id) => navigate(`#/ideas/${encodeURIComponent(id)}`)}
              onOpenWorkspace={(id) => navigate(`#/projects/${encodeURIComponent(id)}`)}
              onSelectProfile={(id) => navigate(`#/u/${encodeURIComponent(id)}`)}
            />
          ))}

        {route.view === 'projects' &&
          (!authReady ? null : !profile ? (
            <SignInGate
              title="Project Workspaces"
              description="Sign in to access workspaces, milestones, shared links, and private team messaging."
              signingIn={signingIn}
              onSignIn={handleSignIn}
            />
          ) : (
            <ProjectsList
              onOpenWorkspace={(id) => navigate(`#/projects/${encodeURIComponent(id)}`)}
              onExploreIdeas={() => navigate('#/')}
            />
          ))}

        {route.view === 'workspace' &&
          (!authReady ? null : !profile ? (
            <SignInGate
              title="Workspace Access"
              description="Sign in to access this project workspace and team discussion."
              signingIn={signingIn}
              onSignIn={handleSignIn}
            />
          ) : (
            <ProjectWorkspaceView
              ideaId={route.id}
              currentUser={profile}
              onBack={() => navigate('#/projects')}
              onOpenPublish={(id) =>
                navigate(`#/projects/${encodeURIComponent(id)}/publish`)
              }
              onOpenIdea={(id) => navigate(`#/ideas/${encodeURIComponent(id)}`)}
              onSelectProfile={(id) => navigate(`#/u/${encodeURIComponent(id)}`)}
            />
          ))}

        {route.view === 'publish-draft' &&
          (!authReady ? null : !profile ? (
            <SignInGate
              title="Publication Sign-Off"
              description="Sign in to prepare or approve this project's public release."
              signingIn={signingIn}
              onSignIn={handleSignIn}
            />
          ) : (
            <PublishProjectView
              ideaId={route.id}
              currentUser={profile}
              onBackToWorkspace={(id) =>
                navigate(`#/projects/${encodeURIComponent(id)}`)
              }
              onViewPublished={(id) => navigate(`#/published/${encodeURIComponent(id)}`)}
            />
          ))}

        {route.view === 'published-list' && (
          <PublishedList
            onOpenPublication={(id) => navigate(`#/published/${encodeURIComponent(id)}`)}
          />
        )}

        {route.view === 'published-detail' && (
          <PublishedDetail
            publicationId={route.id}
            onBack={() => navigate('#/published')}
            onSelectProfile={(id) => navigate(`#/u/${encodeURIComponent(id)}`)}
          />
        )}

        {route.view === 'profile' &&
          (!authReady ? (
            <div className="rounded-xl border border-stone-200 bg-white p-8 text-sm text-stone-500">
              Loading your profile...
            </div>
          ) : !profile ? (
            <SignInGate
              title="Create your Colloquium profile"
              description="Sign in with Google to set up your skills, research interests, GitHub and ORCID links, and weekly availability."
              signingIn={signingIn}
              onSignIn={handleSignIn}
            />
          ) : (
            <>
              <ProfileForm
                profile={profile}
                onSave={handleSaveProfile}
                onViewPublicProfile={(id) => navigate(`#/u/${encodeURIComponent(id)}`)}
              />
              <BlockedUsersPanel />
            </>
          ))}

        {route.view === 'public-profile' && (
          <PublicProfileView
            profileId={route.id}
            isOwnProfile={profile?.id === route.id}
            isSignedIn={Boolean(profile)}
            onBack={() => navigate('#/collaborators')}
            onEditOwn={() => navigate('#/profile')}
          />
        )}

        {route.view === 'admin' &&
          (!authReady ? null : !profile ? (
            <SignInGate
              title="Moderator Sign-In"
              description="Sign in with an administrator account to review safety reports."
              signingIn={signingIn}
              onSignIn={handleSignIn}
            />
          ) : profile.role !== 'admin' ? (
            <div className="max-w-xl mx-auto rounded-xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600">
              Moderator privileges are required to view this queue.
            </div>
          ) : (
            <AdminModerationView />
          ))}
      </main>

      <footer className="border-t border-stone-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
          <span>Colloquium · Open Research & Project Collaboration</span>
          <div className="flex items-center gap-4">
            <a
              href="#/collaborators"
              onClick={(e) => {
                e.preventDefault();
                navigate('#/collaborators');
              }}
              className="hover:text-stone-900"
            >
              Collaborators
            </a>
            {profile?.role === 'admin' && (
              <a
                href="#/admin"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('#/admin');
                }}
                className="hover:text-stone-900 font-medium text-stone-700"
              >
                Moderation Queue
              </a>
            )}
            <span>Email addresses remain private across profiles and messaging.</span>
          </div>
        </div>
      </footer>
      </div>
    </FormAgentProvider>
  );
}
