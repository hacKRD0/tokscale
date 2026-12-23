"use client";

import styled from "styled-components";

const MetadataRow = styled.div`
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 10px 16px;
  border-top: 1px solid var(--service-border);

  @container (max-width: 28rem) {
    grid-template-columns: 1fr;
    gap: 8px;
  }
`;

const MetadataLabel = styled.span`
  padding-top: 4px;
  color: var(--service-text);
  font-size: 13px;
  font-weight: 500;
`;

const MetadataItems = styled.div`
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  gap: 6px;
`;

const MetadataChip = styled.span`
  max-width: 180px;
  overflow: hidden;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--service-surface-muted);
  color: var(--service-text-muted);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

export function ProfileMetadataList({ label, items }: { label: string; items: string[] }) {
  return <MetadataRow>
    <MetadataLabel>{label}</MetadataLabel>
    <MetadataItems role="list" aria-label={label}>
      {items.map(item => <MetadataChip role="listitem" key={item} title={item}>{item}</MetadataChip>)}
    </MetadataItems>
  </MetadataRow>;
}
