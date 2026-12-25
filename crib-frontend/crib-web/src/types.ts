// These match the DTO records in Crib.Api/Models/Dtos.cs.
// The API sends camelCase JSON, and ids and dates arrive as strings.

export type Profile = {
    id: string
    displayName: string
    preferredLang: string
}

export type RoomSummary = {
    id: string
    name: string
    memberCount: number
    createdAt: string
}

export type Member = {
    userId: string
    displayName: string
    preferredLang: string
}

export type RoomDetail = {
    id: string
    name: string
    createdAt: string
    members: Member[]
}

export type Invite = {
    code: string
    expiresAt: string
}
