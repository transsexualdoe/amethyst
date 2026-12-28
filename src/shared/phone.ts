/** Only this read-only slice of the library goes to the phone. */
export interface PhoneTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  albumId?: string;
  trackNumber?: number;
  discNumber?: number;
  durationMs: number;
  dateAdded?: string;
  cover?: string;
}

export interface PhonePlaylist {
  id: string;
  name: string;
  trackIds: string[];
  leftOut: number;
}

/** A playlist the PC made from what the listener plays. */
export interface PhoneMix {
  id: string;
  name: string;
  description: string;
  trackIds: string[];
}

export interface PhoneLibrary {
  tracks: PhoneTrack[];
  playlists: PhonePlaylist[];
  mixes: PhoneMix[];
}

/** Only the PC sees the list of phones and pairing code. */
export interface PairedPhone {
  id: string;
  name: string;
  pairedAt: string;
  lastSeenAt: string;
}

export type PhoneReport =
  | { state: 'off' }
  | { state: 'failed'; reason: string }
  | {
      state: 'on';
      address: string | null;
      otherAddresses: string[];
      code: string;
      expiresAt: number;
      phones: PairedPhone[];
    };
