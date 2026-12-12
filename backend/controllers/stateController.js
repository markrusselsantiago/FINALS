import {
  importIndexedDbState,
  migrationStatus,
  readApplicationState,
  saveApplicationState,
  updateInquiryRecord,
} from "../services/stateService.js";

export async function getState(request, response, next) {
  try {
    response.status(200).json(await readApplicationState(request.user));
  } catch (error) {
    next(error);
  }
}

export async function putState(request, response, next) {
  try {
    const { data, expectedRevision, changedSections } = request.body || {};
    if (!Number.isSafeInteger(Number(expectedRevision)) || Number(expectedRevision) < 0) {
      return response.status(400).json({ error: "expectedRevision must be a non-negative integer." });
    }

    const revision = await saveApplicationState(
      request.user,
      data,
      Number(expectedRevision),
      changedSections,
    );
    response.status(200).json({ revision });
  } catch (error) {
    next(error);
  }
}

export async function patchInquiry(request, response, next) {
  try {
    const { status, note, expectedRevision } = request.body || {};
    if (!Number.isSafeInteger(Number(expectedRevision)) || Number(expectedRevision) < 0) {
      return response.status(400).json({ error: "expectedRevision must be a non-negative integer." });
    }

    const result = await updateInquiryRecord(
      request.user,
      request.params.id,
      { status, note, expectedRevision: Number(expectedRevision) },
    );
    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getMigrationStatus(request, response, next) {
  try {
    response.status(200).json(await migrationStatus(request.user));
  } catch (error) {
    next(error);
  }
}

export async function migrateIndexedDb(request, response, next) {
  try {
    const result = await importIndexedDbState(request.user, request.body?.data);
    response.status(result.alreadyComplete ? 200 : 201).json(result);
  } catch (error) {
    next(error);
  }
}
