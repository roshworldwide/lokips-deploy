import { DropsPage } from "@/components/lokips/drops-page";
import { ProfileSheet } from "@/components/lokips/other-pages";
import { EventSheets } from "@/components/lokips/event-sheets";
import { UploadSheet } from "@/components/lokips/upload-sheet";
import { DropViewer } from "@/components/lokips/viewer";
import { useDrops } from "@/lib/drops/store";

export function Shell() {
  const { viewer, uploadOpen, openPerson, uploading, profileId, closeProfile } = useDrops();

  return (
    <div className="lokips min-h-dvh bg-wash">
      <div className="phone-shell mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-paper">
        <header className="flex h-14 shrink-0 items-center px-4">
          <p className="text-lg font-semibold tracking-tight text-blue">Drops</p>
        </header>
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <DropsPage />
        </main>
      </div>
      {viewer ? <DropViewer /> : null}
      {profileId ? (
        <ProfileSheet
          id={profileId}
          onClose={closeProfile}
          onOpenDrop={() => {
            const id = profileId;
            closeProfile();
            openPerson(id);
          }}
        />
      ) : null}
      {uploadOpen ? <UploadSheet /> : null}
      <EventSheets />
      {uploading ? (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center">
          <div className="upload-banner w-full max-w-md px-3 pt-4 safe-pt">
            <div className="flex items-center gap-3 rounded-2xl bg-ink px-3 py-2.5 text-paper shadow-sheet">
              <span className="size-11 shrink-0 overflow-hidden rounded-xl bg-paper/10">
                {uploading.preview ? <img src={uploading.preview} alt="" className="size-full object-cover" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{uploading.label}</span>
                <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-paper/20">
                  <span className="upload-bar block h-full rounded-full bg-blue" />
                </span>
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
