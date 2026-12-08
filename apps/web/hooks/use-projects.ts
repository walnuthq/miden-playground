import { useExportStore, useMiden } from "@miden-sdk/react";
import useGlobalContext from "@/components/global-context/hook";
import useNetwork from "@/hooks/use-network";
import { asMockClient, dumpMockChain } from "@/lib/mock-chain";
import type { NetworkId } from "@/lib/types/network";
import type { Project, ProjectKind } from "@/lib/types/project";
import type { State } from "@/lib/types/state";
import {
  deleteProject,
  getProject,
  isRestorable,
  listProjects,
  putProject,
} from "@/lib/utils/project";
import { stateDeserializer, stateSerializer } from "@/lib/utils/state";
import {
  workspaceLeft,
  workspaceWorkSettled,
} from "@/lib/utils/workspace-guard";

type ProjectRef = { kind: ProjectKind; id: string; name: string };

// Saves and loads projects: the app state together with the client store it
// describes. Restoring one is up to the caller, with `pushState` and the
// loaded store as `nextStore`, so the store is imported like any other.
const useProjects = () => {
  const { networkId } = useNetwork();
  const { exportStore } = useExportStore();
  const { client } = useMiden();
  const { dispatch: _dispatch, ...state } = useGlobalContext();
  // A snapshot of the current state and client store. `stateOverrides` go
  // into the serialized state: a Save as stamps the new project's id and name
  // into its snapshot before the dispatch that sets them has applied.
  const snapshotProject = async (
    { kind, id, name }: ProjectRef,
    stateOverrides: Partial<State> = {},
  ): Promise<Project> => {
    // A tutorial's start-up accounts are built in several transactions: a
    // store dumped between two of them is one its chain disagrees with.
    await workspaceWorkSettled();
    const store = await exportStore();
    // A MockChain sandbox's chain isn't in its store. Dumped after the store:
    // a block proven in between leaves the store behind the chain, which a
    // sync makes up for. A store ahead of its chain never syncs again.
    const mockClient = await asMockClient(client);
    return {
      version: 1,
      kind,
      id,
      name,
      networkId,
      savedAt: Date.now(),
      state: stateSerializer({ ...state, ...stateOverrides }),
      store,
      ...(mockClient ? { mockChain: await dumpMockChain(mockClient) } : {}),
    };
  };
  const saveProject = async (
    ref: ProjectRef,
    stateOverrides?: Partial<State>,
  ) => {
    // During a switch, the store is being cleared and imported: a snapshot of
    // it would overwrite the project with that.
    const refuseIfLeft = () => {
      if (workspaceLeft(state.workspaceRun)) {
        throw new Error("This workspace is being replaced.");
      }
    };
    refuseIfLeft();
    const project = await snapshotProject(ref, stateOverrides);
    refuseIfLeft();
    await putProject(project);
    return project;
  };
  // The saved project's state and store dump, or null when there is none or
  // it can't be restored (deleted then) on its network, or on
  // `expectedNetworkId` when given (a tutorial's: its snapshot must come from
  // the network the tutorial runs on).
  const loadProject = async (
    kind: ProjectKind,
    id: string,
    expectedNetworkId?: NetworkId,
  ) => {
    const project = await getProject(kind, id);
    if (!project) {
      return null;
    }
    if (!isRestorable(project, expectedNetworkId ?? project.networkId)) {
      await deleteProject(kind, id);
      return null;
    }
    return {
      name: project.name,
      networkId: project.networkId,
      state: stateDeserializer(project.state),
      store: project.store,
      mockChain: project.mockChain ?? null,
      savedAt: project.savedAt,
    };
  };
  return {
    snapshotProject,
    saveProject,
    loadProject,
    deleteProject,
    listProjects,
  };
};

export default useProjects;
