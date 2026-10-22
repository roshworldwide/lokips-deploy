import { useState } from "react";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import { MessageFields, useCopyOk } from "@/components/message-fields";
import { Button, Card, EmptyState, ErrorState, SkeletonStack } from "@/components/kit";
import { formatDateTimeIST } from "@/lib/format";

export function TemplateEditPage() {
  const { key } = useParams({ from: "/_app/notifications/templates/$key" });
  const search = useSearch({ from: "/_app" });
  const queryClient = useQueryClient();
  const template = useQuery({ queryKey: ["template", key], queryFn: () => getApi().template(key) });
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => getApi().notificationRules() });
  const versions = useQuery({ queryKey: ["template", key, "versions"], queryFn: () => getApi().templateVersions(key) });
  const [title, setTitle] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const currentTitle = title ?? template.data?.title ?? "";
  const currentBody = body ?? template.data?.body ?? "";
  const ok = useCopyOk(currentTitle, currentBody, rules.data, template.data?.variables ?? []);
  const save = useMutation({
    mutationFn: () => getApi().updateTemplate(key, { title: currentTitle, body: currentBody }),
    onSuccess: async () => {
      setTitle(null);
      setBody(null);
      setNote("Saved as a new version.");
      await queryClient.invalidateQueries({ queryKey: ["template", key] });
      await queryClient.invalidateQueries({ queryKey: ["templates"] });
    },
  });
  const restore = useMutation({
    mutationFn: (version: { title: string; body: string }) => getApi().updateTemplate(key, version),
    onSuccess: async () => {
      setTitle(null);
      setBody(null);
      setNote("Restored as a new version.");
      await queryClient.invalidateQueries({ queryKey: ["template", key] });
    },
  });

  if (template.isPending || rules.isPending) return <SkeletonStack />;
  if (template.isError) return <ErrorState message={errorText(template.error)} onRetry={() => void template.refetch()} />;
  if (rules.isError) return <ErrorState message={errorText(rules.error)} onRetry={() => void rules.refetch()} />;

  return (
    <div className="grid gap-4">
      <Link to="/notifications" search={{ ...search, tab: "templates" }} className="text-sm font-medium text-primary">
        Back to templates
      </Link>
      <div>
        <h2 className="text-lg font-semibold">{template.data.name}</h2>
        <p className="num text-xs text-muted">
          {template.data.key} · version {template.data.version}
        </p>
      </div>
      <Card>
        <MessageFields
          title={currentTitle}
          body={currentBody}
          rules={rules.data}
          variables={template.data.variables}
          sampleValues={template.data.sampleValues}
          onTitle={setTitle}
          onBody={setBody}
        />
        {save.isError ? <p className="mt-3 text-sm text-down">{errorText(save.error)}</p> : null}
        {note ? <p className="mt-3 text-sm text-up">{note}</p> : null}
        <Button className="mt-4" disabled={!ok || save.isPending} onClick={() => save.mutate()}>
          Save
        </Button>
      </Card>
      <Card>
        <h3 className="mb-3 text-sm font-semibold">Versions</h3>
        {versions.isPending ? (
          <SkeletonStack />
        ) : versions.isError ? (
          <ErrorState message={errorText(versions.error)} onRetry={() => void versions.refetch()} />
        ) : versions.data.items.length === 0 ? (
          <EmptyState text="No earlier versions." />
        ) : (
          <ul className="grid gap-3">
            {versions.data.items.map((version) => (
              <li key={version.version} className="border-b border-line pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold">Version {version.version}</div>
                    <div className="text-xs text-muted">
                      {formatDateTimeIST(version.at)} · {version.by}
                    </div>
                  </div>
                  <Button variant="outline" disabled={restore.isPending} onClick={() => restore.mutate(version)}>
                    Restore
                  </Button>
                </div>
                <p className="mt-2 text-sm">{version.title}</p>
                <p className="text-sm text-muted">{version.body}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
