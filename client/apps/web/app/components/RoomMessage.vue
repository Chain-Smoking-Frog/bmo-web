<template>
  <UContextMenu :items="menuItems" :disabled="menuOff" :content="menuContent">
    <!-- The reactions at the menu's head as the messenger offers them: a strip of emojis, the reader's own marked.
         Each is the library's square ghost button with the emoji at the icon's size, the reader's own pressed in
         the accent's soft wash; the strip is as wide as its buttons, one even gap apart. -->
    <template #reactions>
      <span data-reaction-strip class="flex items-center gap-1" role="group" :aria-label="$t('room.action.react')">
        <UButton
          v-for="choice in strip"
          :key="choice.emoji"
          color="neutral"
          variant="ghost"
          square
          :active="choice.mine"
          active-color="primary"
          active-variant="soft"
          :aria-pressed="choice.mine"
          @click="choice.press()"
        >
          <span class="grid size-5 place-items-center text-lg leading-none">{{ choice.emoji }}</span>
        </UButton>
      </span>
    </template>

    <!-- The row's own padding is breathing room for the box it becomes when it is hovered, chosen
         or brought into view, and nothing else: it is the same top and bottom so that box sits
         square around what it holds, and its side room stands outside the column the message reads
         in, so the words keep their full width and never touch the box's edge. The space between one message and
         the next is the feed's, not a tail hung under each row — a tail is drawn inside the row it
         belongs to, so a chosen message would light up the empty ground beneath it, and the reader
         reads the gap as belonging to the message above rather than lying between the two. What
         the message says of itself — its name, its time and what it was reacted with — stands
         inside its bubble. Half the step between two bubbles of a run is each row's own room, so
         the run's step is the conversation's measure.

         On a touch screen a held finger chooses messages rather than letters, so the words are
         not selectable there — except in a message already chosen, where holding them is the
         browser's own selection and copy.

         The feed reads a new part from its first row, which it never carries past the top. The
         row's scroll margin is the day mark held at that top, so the row's first line stands clear
         under it. -->
    <div
      class="group/row -mx-3 scroll-mt-10 rounded-lg px-3 py-[calc(var(--chat-message-gap)/4)] transition-colors"
      :class="[
        props.selecting ? 'cursor-pointer' : '',
        letters,
        props.quoting ? 'bg-primary/5' : '',
        props.flashed && !props.selected ? 'bg-primary/10 ring-1 ring-primary/40' : ''
      ]"
      :data-quoting="props.quoting ? '' : undefined"
      :data-message="props.item.key"
      :data-message-id="props.item.messageId ?? undefined"
      :data-row="props.item.key"
      :data-mine="props.item.look.side === 'right' ? '' : undefined"
      :data-pending="props.item.pending === null ? undefined : ''"
      :data-choosable="props.item.pending === null ? '' : undefined"
      :tabindex="props.roving ? 0 : -1"
      :aria-haspopup="menuOff ? undefined : 'menu'"
      @pointerdown="onPointerDown"
      @contextmenu="onContextMenu"
      @focus="emit('focused', props.item.key)"
      @keydown.enter="onEnter"
      @keydown.up="onMove($event, -1)"
      @keydown.down="onMove($event, 1)"
      @click="onClick"
    >
      <div :class="props.selecting ? (textChoosable ? 'pointer-events-none pointer-coarse:pointer-events-auto' : 'pointer-events-none') : ''">
        <!-- Choosing opens a column of its own width at the leading edge, the same for every row
             (docs/web.md, the room screen's section on choosing and copying), and the mark stands in it beside the message rather
             than over it. It stands on the centre of the row's first line and keeps no room of its
             own above it, so a row of one line has it at its middle and a row of many lines keeps
             it beside its first line: its cell is one line of that line's own type tall, set where
             that line starts. It hangs out of the reading column by less than the row's own side
             padding, so it stays inside the box the row becomes. It slides in from past the
             column's edge as the message slides aside, in a cell that cuts it off there, so
             nothing fades while the row moves. The mark is a checkbox's own square, the shape the select-all checkbox
             over the list carries, so one list is not read as two ways of choosing, and it is what
             answers a pointer over the row and a press on it. It stands in every row all along,
             hidden past the cell's edge while nothing is being chosen, so opening and closing
             choosing makes and removes nothing in any row and only moves what is there. -->
        <div class="relative">
          <div class="absolute -start-(--chat-choose-hang) flex h-lh w-(--chat-choose-mark) items-center overflow-hidden" :class="markLine" aria-hidden="true">
            <span
              class="flex size-(--chat-choose-mark) items-center justify-center rounded-sm border transition-[translate,visibility]"
              :class="[
                choosingMotion,
                props.selecting ? '' : 'invisible -translate-x-(--chat-choose-room)',
                props.selected
                  ? 'border-primary bg-primary text-inverted group-hover/row:bg-primary/85 group-active/row:bg-primary/75'
                  : 'border-accented text-transparent group-hover/row:border-primary group-active/row:bg-primary/10'
              ]"
            >
              <UIcon name="i-material-symbols-check" class="size-3" />
            </span>
          </div>

          <!-- A message on the leading side slides aside by the column's width, by transform
               alone, so its bubble keeps its width and its lines; the bubble's widest keeps that
               much clear on its far side at all times, so it is never cut there. The owner's
               messages stay, the column already clear beside them, and a system line keeps it
               clear on both sides. -->
          <div :class="slide">
            <!-- A line the bot sent as the service stands as a system line, worded and placed like
                 the date mark: centred and muted, its time after it, with no photo, name line or
                 bubble, so the chat agent is not seen to have said it. It is still a message of the room, so
                 the row around it is chosen, copied and answered as any other. -->
            <p v-if="props.item.notice" :id="props.item.key" data-notice data-words class="px-(--chat-choose-room) text-center text-sm text-muted" :class="wordsWrap">
              {{ props.item.shownText }}
              <span class="ms-1 text-dimmed tabular-nums">{{ clock }}</span>
            </p>

            <UChatMessage
              v-else
              :id="props.item.key"
              :role="props.item.look.role"
              :side="props.item.look.side"
              variant="naked"
              :ui="sideLayout(props.item.look.side)"
              :parts="props.item.parts"
            >
              <!-- The photo is the run's, standing once beside its last bubble (RoomSenderRun);
                   every row keeps the photo's room, so the bubbles of a run start on one line. An account
                   that hides its own photo keeps no room on its own rows either. -->
              <template v-if="props.item.look.side !== 'right' || ownPhoto" #leading>
                <span class="size-(--chat-face) shrink-0" aria-hidden="true" />
              </template>

              <template #content>
                <!-- A sticker sent with words stands as the picture alone over the bubble its words stand in, a
                     run's step above it in place of the step the message's parts keep, rising with it (docs/web.md,
                     the room screen's wordless messages). On the reader's own side both hold to the trailing edge. -->
                <div
                  v-if="!bare && stuck"
                  class="flex mb-(--chat-message-gap)"
                  :class="[props.item.look.side === 'right' ? 'justify-end' : '', props.arriving ? 'bubble-rise' : '']"
                >
                  <MessageSticker :src="stickerPicture" :attachment="stickerFile" :emoji="stickerEmoji" :chat-id="props.chatId" :message-id="archivedId" :alt="$t('room.label.sticker_preview')" />
                </div>

                <!-- Everything the message says of itself stands inside its bubble (docs/web.md,
                     「Every message is a bubble」): the run's name at its head, a quote, a picture
                     running to its edges, the words, the reactions on a line of their own, and the
                     meta line at its foot. The bubble keeps no inner room of its own, since a
                     picture runs to its edges: each part keeps the room itself, and the bubble cuts
                     what it holds at its own corners. Its tail hangs outside that cut. -->
                <!-- A message that has just arrived rises a short way into its place, and one the
                     owner has just sent rises out of the input bar (the room screen draws that rise
                     over this bubble): only the bubble moves, never the row the conversation
                     measures. -->
                <div
                  ref="bubble"
                  data-bubble
                  class="relative"
                  :class="[bubbleClass, albumed ? 'w-80 max-w-full' : pictured ? 'w-fit max-w-80' : 'w-fit max-w-full', props.arriving ? 'bubble-rise' : '', props.item.look.side === 'right' ? 'ms-auto' : '', bare && pictured ? 'rounded-(--chat-radius)' : '']"
                >
                  <!-- Ahead of the content, so the tail lies over the ground and under words and pictures. -->
                  <BubbleTail v-if="!bare" :side="props.item.look.side" />

                  <div class="relative flex flex-col overflow-hidden rounded-inherit">
                    <!-- The sender's name, once at the head of the run's first bubble, and the
                         message this one answers: a line pressed to go there, one the archive does
                         not hold going nowhere. -->
                    <div v-if="head" class="flex min-w-0 flex-col gap-(--chat-meta-gap) px-(--chat-pad-x) pt-(--chat-pad-y)" :class="pictured ? 'pb-(--chat-pad-y)' : ''">
                      <!-- A message the owner forwarded stands marked with who said the original, and a press opens it
                           there (docs/web.md, 「What was done to a message」). -->
                      <NuxtLink
                        v-if="props.item.forwarded !== undefined"
                        data-forwarded
                        :to="`/rooms/${props.item.forwarded.room}?at=${props.item.forwarded.messageId}`"
                        class="flex min-w-0 items-center gap-1 text-sm leading-(--chat-meta-line) text-dimmed hover:text-default"
                      >
                        <UIcon name="i-material-symbols-forward" class="size-3.5 shrink-0" aria-hidden="true" />
                        <span class="truncate">{{ $t("room.label.forwarded", { name: props.item.forwarded.senderName }) }}</span>
                      </NuxtLink>
                      <!-- A message stands under the name of whoever said it, and nothing beside it (docs/web.md, the
                           naming rule). -->
                      <span data-words v-if="named" data-name class="truncate text-sm leading-(--chat-meta-line) font-medium" :class="nameColour(senderIdentity(props.item))">{{ props.item.senderName }}</span>
                      <!-- A live talk's voice that was not the sender's, by the account it sounded like or by the number of a
                           voice nobody registered; the name above stays the sender's (docs/web.md, 「Live talk」). -->
                      <span v-if="heardAs !== ''" data-heard-speaker class="flex min-w-0 items-center gap-1 text-sm leading-(--chat-meta-line) text-dimmed">
                        <UIcon name="i-material-symbols-graphic-eq" class="size-3.5 shrink-0" aria-hidden="true" />
                        <span class="truncate">{{ heardAs }}</span>
                      </span>
                      <RoomQuote
                        v-if="headQuote !== null"
                        :quotes="[headQuote]"
                        :chat-id="props.chatId"
                        class="mb-2"
                        @jump="emit('jump', $event)"
                      />
                    </div>

                    <!-- The pictures of one send stand together as the album they went out as, a
                         mosaic filling the bubble's width; one picture stands alone. Either runs to the bubble's edges, and the
                         caption the send carried stands under it. -->
                    <AlbumMosaic
                      v-if="(props.item.album ?? []).length > 1"
                      :pictures="props.item.album!"
                      :sender-name="props.item.senderName"
                      :stamp="stamp"
                    />

                    <MessageImage
                      v-else-if="props.item.imageUrl !== null && !props.item.stickerPicture"
                      :src="props.item.imageUrl"
                      :message-id="props.item.messageId ?? undefined"
                      flush
                      :known="props.item.imageShape ?? null"
                      :title="`${props.item.senderName} · ${stamp}`"
                    />

                    <!-- A video stands as a picture does, its still running to the bubble's edges, and its file line
                         and the caption stand under it in the inner room. -->
                    <MessageVideo
                      v-for="video in stills"
                      :key="video.id"
                      :attachment="video"
                      :chat-id="props.chatId"
                      :message-id="archivedId"
                    />

                    <!-- An animation stands as a picture does, playing over and over where it stands with no player and no
                         file line, and the caption under it (docs/web.md, the room screen's animations). -->
                    <MessageAnimation
                      v-for="animation in moving"
                      :key="animation.id"
                      :attachment="animation"
                      :chat-id="props.chatId"
                      :message-id="archivedId"
                    />

                    <!-- The time stands at the bubble's trailing foot, on the blank kept at the right of
                         the last line without taking a line in the flow. Over a picture with nothing under
                         it, it stands on the picture's foot instead. -->
                    <div :class="bodyLook">
                      <!-- A sticker sent alone stands as the picture alone in its fixed box, its time beside its foot. -->
                      <MessageSticker v-if="bare && stuck" :src="stickerPicture" :attachment="stickerFile" :emoji="stickerEmoji" :chat-id="props.chatId" :message-id="archivedId" :alt="$t('room.label.sticker_preview')" />

                      <!-- A voice note stands the words heard in it, or the one line that it could not be heard; its play chip
                           stands beside the time (docs/web.md, the room screen's sound messages). -->
                      <div v-if="said" class="flex min-w-0 basis-full flex-col gap-1" data-voice>
                        <p v-if="transcript !== null" data-transcript class="min-w-0 break-words whitespace-pre-wrap">{{ transcript }}</p>
                        <p v-else-if="voiceFailed" data-voice-failed class="text-sm text-dimmed">{{ $t("room.label.voice_failed") }}</p>
                      </div>

                      <!-- A message that shares a place stands as its card in place of the words the archive wrote for it. -->
                      <MessagePlace v-if="props.item.place !== undefined" :place="props.item.place" />

                      <!-- What the room actually said is marked as words. With a mouse, dragging across
                           them selects them; with a finger, they are selected by holding them once their
                           message is chosen. They break between words, a Korean one included, and fold
                           anywhere only where a run of them is wider than the bubble. -->
                      <div
                        v-else-if="worded"
                        class="min-w-0 max-w-full grow"
                        :class="[wordsWrap, props.item.thinking ? 'text-muted' : '']"
                        :data-thinking="props.item.thinking ? '' : undefined"
                        data-words
                        @click.capture="pressLink"
                      >
                        <!-- A message of passages quoted from the room stands its typed words first and each passage
                             as a quote with the words put on it (docs/web.md, the room screen's section on quoting
                             passages). -->
                        <template v-if="quoted !== null">
                          <TelegramText v-if="quoted.words !== ''" :text="quoted.words" :chat-id="props.chatId" :message-id="archivedId" class="mb-2" />
                          <RoomQuote
                            v-for="group in readQuotes"
                            :key="group.messageId"
                            :quotes="group.quotes"
                            :chat-id="props.chatId"
                            class="mt-2 first:mt-0 [[data-meta-float]+&]:mt-0"
                            @jump="emit('jump', $event)"
                          />
                        </template>
                        <TelegramText v-else-if="props.item.shownText" :text="props.item.shownText" :expressions="props.item.expressions" :formats="props.item.formats" :markdown="props.item.look.markdown" :chat-id="props.chatId" :message-id="archivedId" />

                        <!-- A deleted message keeps its place as one quiet line (docs/web.md, 「What was done to a message」);
                             one deleted on its messenger still holds its words, its picture or its sticker, which a press
                             on the line opens. -->
                        <template v-else-if="empty">
                          <button
                            v-if="props.item.deleted && (props.item.deletedText || props.item.deletedImageUrl || props.item.deletedSticker || props.item.deletedStickerEmoji)"
                            type="button"
                            class="text-muted italic underline decoration-dotted underline-offset-2 hover:text-default"
                            data-deleted
                            :aria-expanded="showingDeleted"
                            @click.stop="showingDeleted = !showingDeleted"
                          >
                            {{ showingDeleted ? $t("room.label.deleted_message_hide") : $t("room.label.deleted_message_show") }}
                          </button>
                          <p v-else class="text-muted italic" :data-deleted="props.item.deleted ? '' : undefined">
                            {{ props.item.deleted ? $t("room.label.deleted_message") : $t("room.label.empty_message") }}
                          </p>
                          <img
                            v-if="showingDeleted && props.item.deletedImageUrl"
                            data-deleted-picture
                            :src="props.item.deletedImageUrl"
                            :alt="$t('room.label.deleted_picture')"
                            class="mt-1 max-h-80 max-w-full rounded-md border-s-2 border-default ps-2 object-contain"
                            loading="lazy"
                          />
                          <div v-if="showingDeleted && (props.item.deletedSticker || props.item.deletedStickerEmoji)" data-deleted-sticker class="mt-1 border-s-2 border-default ps-2">
                            <MessageSticker
                              :src="null"
                              :attachment="props.item.deletedSticker ?? null"
                              :emoji="props.item.deletedStickerEmoji ?? null"
                              :chat-id="props.chatId"
                              :message-id="archivedId"
                              :alt="$t('room.label.sticker_preview')"
                            />
                          </div>
                          <p v-if="showingDeleted && props.item.deletedText" data-deleted-words class="mt-1 border-s-2 border-default ps-2 text-toned whitespace-pre-wrap break-words">
                            {{ props.item.deletedText }}
                          </p>
                        </template>
                      </div>

                      <!-- An agent's request for a secret stands under the words as a card of its own (docs/web.md,
                           the secret store section). Its floor at nought lets the cards' cut lines give way to the
                           bubble's width instead of holding the bubble open to their whole length. -->
                      <div v-if="secretRequests.length > 0" class="flex min-w-0 basis-full flex-col gap-2" data-secret-requests>
                        <SecretRequestCard
                          v-for="request in secretRequests"
                          :key="request.name"
                          :request="request"
                          :chat-id="props.chatId"
                          :sent-at="props.item.sentAt"
                        />
                      </div>

                      <LinkPreviews
                        v-if="carded"
                        class="basis-full"
                        :chat-id="props.chatId"
                        :message-id="archivedId"
                        :text="props.item.text"
                      />

                      <!-- A file's line takes the bubble's whole width and no more: without its floor
                           at nought the player's own 320 px would push past a narrower bubble. -->
                      <!-- A player keeps from whatever stands above it the room a picture keeps from its caption. -->
                      <div
                        v-for="(attachment, index) in filed"
                        :key="attachment.id"
                        class="flex min-w-0 flex-col gap-1 text-sm"
                        :class="[voiced ? '' : 'basis-full', heard(attachment) && (worded || links.length > 0 || index > 0) ? 'mt-(--chat-media-step)' : '']"
                      >
                        <!-- A sticker whose file is not kept stands as its words. -->
                        <TelegramAsset v-if="attachment.kind === 'sticker'" :attachment="attachment" :chat-id="props.chatId" :message-id="archivedId" :fallback="$t('room.label.sticker_preview')" />
                        <!-- A sound the browser can play stands as the player, which carries its size and download
                             itself; a video's still stands over the inner room, and its file line here. -->
                        <div v-else-if="heard(attachment)" data-sound class="flex w-80 max-w-full min-w-full items-center gap-2">
                          <AudioPlayer
                            class="min-w-0 flex-1"
                            :src="`${mediaUrl(attachment.kind, props.chatId, archivedId)}?item=${attachment.id}`"
                            :download="`${mediaUrl(attachment.kind, props.chatId, archivedId)}?item=${attachment.id}&as=download`"
                            :name="attachment.name"
                            :size="attachment.bytes === null ? null : fileSizeText(attachment.bytes)"
                            :trail-room="playerLast && index === filed.length - 1 ? metaWidth : null"
                          />
                        </div>
                        <!-- A file stands as a line of its own on the bubble's ground, as the messenger
                             stands one, with no frame of its own: its mark, its name over its size, and the way
                             to take it at the trailing end, a spinner while the file is awaited. The name wraps
                             rather than being cut, since it is the file's own. -->
                        <div
                          v-if="attachment.kind !== 'sticker' && !heard(attachment)"
                          data-attachment
                          class="flex max-w-full items-center gap-3"
                          :class="attachment.available ? '' : 'text-muted'"
                        >
                          <UIcon data-attachment-mark :name="attachment.kind === 'audio' ? 'i-material-symbols-audio-file-outline' : attachment.kind === 'video' ? 'i-material-symbols-video-file-outline' : 'i-material-symbols-draft-outline'" class="size-8 shrink-0 text-dimmed" />
                          <div class="flex min-w-0 flex-1 flex-col">
                            <span data-attachment-name class="break-all">{{ attachment.name }}</span>
                            <span v-if="attachment.bytes !== null" data-attachment-size class="text-muted tabular-nums">{{ fileSizeText(attachment.bytes) }}</span>
                          </div>
                          <UTooltip v-if="attachment.available" :text="$t('common.aria.download_named', { name: attachment.name })">
                            <UButton
                              size="sm"
                              color="neutral"
                              variant="ghost"
                              icon="i-material-symbols-download"
                              :to="`${mediaUrl(attachment.kind, props.chatId, archivedId)}?item=${attachment.id}&as=download`"
                              external
                              download
                              :aria-label="$t('common.aria.download_named', { name: attachment.name })"
                              @click.stop
                            />
                          </UTooltip>
                          <span v-else-if="attachment.awaiting" data-attachment-awaiting class="flex size-7 shrink-0 items-center justify-center" role="img" :aria-label="$t('room.label.file_awaited')">
                            <UIcon name="i-material-symbols-progress-activity" class="size-4 animate-spin" />
                          </span>
                          <span v-else data-attachment-unreceivable class="shrink-0 text-muted">{{ $t("room.label.unreceivable") }}</span>
                        </div>
                      </div>

                      <!-- The inline URL buttons Telegram attached under the message stand under its content as links
                           opening in a new tab (docs/web.md, the links rule). -->
                      <div v-if="buttonLinks.length > 0" data-buttons class="flex min-w-0 max-w-full basis-full flex-col gap-1">
                        <a v-for="(button, at) in buttonLinks" :key="at" data-button :href="button.url" target="_blank" rel="noopener noreferrer" class="break-all text-primary underline underline-offset-2 hover:text-primary/80">{{ button.text }}</a>
                      </div>

                      <!-- The meta line's row under a box, 8px clear of it with the gap above. -->
                      <div v-if="boxLast" class="h-6 w-full shrink-0" data-meta-row />

                      <!-- Who reacted to the message stands on a line of its own inside the bubble, above the meta
                           line, as the messenger lays them (docs/web.md, 「What was done to a message」). -->
                      <RoomReactions v-if="reactions.length > 0" class="basis-full pt-(--chat-meta-gap)" :reactions="reactions" :trail-room="bare ? null : metaWidth" @react="emit('react', props.item.key, $event)" />

                      <!-- The meta line carries the time, its marks and the play chip, at the bubble's trailing foot. -->
                      <RoomMetaLine :over-picture="overPicture" :beside-picture="bare && stuck" :alone="metaAlone" @room="metaWidth = $event">
                        <template #clock>
                          <!-- A pinned message wears the pin; an edited one says so, and when, in its tooltip. -->
                          <HintTip v-if="props.item.pinnedAt" :text="$t('room.label.pinned_at', { time: formatStamp(props.item.pinnedAt) })" class="pointer-events-auto inline-flex" data-pinned>
                            <UIcon name="i-material-symbols-keep" class="size-4" :aria-label="$t('room.label.pinned')" role="img" />
                          </HintTip>
                          <HintTip v-if="props.item.editedAt && !props.item.deleted" :text="$t('room.label.edited_at', { time: formatStamp(props.item.editedAt) })" class="pointer-events-auto" data-edited>
                            {{ $t("room.label.edited") }}
                          </HintTip>
                          <!-- The play chip, as small as the time; its press area reaches past it for a finger. While messages
                               are chosen a press on it is the choosing. -->
                          <button
                            v-if="chipped"
                            type="button"
                            class="relative flex h-(--chat-meta-line) items-center gap-1 rounded-sm text-sm leading-(--chat-meta-line) tabular-nums transition-colors before:absolute before:-inset-y-2 before:-start-1 before:-end-5 before:content-[''] disabled:opacity-50"
                            :class="[chipLook(true, overPicture || bare), props.selecting ? 'pointer-events-none' : 'pointer-events-auto']"
                            :aria-label="props.chip === null ? $t('room.action.voice_play') : $t('room.action.voice_stop')"
                            :disabled="props.talking"
                            data-voice-play
                            @click.stop="emit('voice', props.item)"
                          >
                            <UIcon :name="chipIcon" class="size-4 shrink-0" :class="{ 'animate-spin': props.chip === 'starting' }" />
                            <span v-if="voiceSeconds !== null">{{ playClock(voiceSeconds) }}</span>
                          </button>
                          <span data-clock>{{ clock }}</span>
                          <!-- Where a message of the reader's own stands on its way, one mark in a column
                               of its own width beside the time, so a change of state changes the mark and
                               nothing beside or under it. A failed one says why it did not go on hover and is
                               pressed for why and what next, and one that waits for a bot or is being checked
                               for deleting. -->
                          <span v-if="markShown" data-send-mark class="pointer-events-auto inline-flex size-5 items-center justify-center" @pointerdown.stop @click.stop>
                            <UDropdownMenu v-if="mark === 'failed'" :items="failedItems" :content="{ align: 'end' }">
                              <UTooltip :text="failedReason">
                                <UButton
                                  data-send-failure
                                  size="xs"
                                  color="error"
                                  variant="ghost"
                                  icon="i-material-symbols-error"
                                  class="size-5 justify-center p-0"
                                  :aria-label="`${$t('room.status.not_sent')}: ${failedReason}`"
                                />
                              </UTooltip>
                            </UDropdownMenu>
                            <UDropdownMenu v-else-if="mark === 'undelivered'" :items="undeliveredItems" :content="{ align: 'end' }">
                              <UTooltip :text="undeliveredWord">
                                <UButton
                                  data-send-undelivered
                                  size="xs"
                                  color="error"
                                  variant="ghost"
                                  icon="i-material-symbols-error"
                                  class="size-5 justify-center p-0"
                                  :aria-label="undeliveredWord"
                                />
                              </UTooltip>
                            </UDropdownMenu>
                            <UDropdownMenu v-else-if="mark === 'waiting' || mark === 'checking'" :items="heldItems" :content="{ align: 'end' }">
                              <UTooltip :text="markWord">
                                <UButton
                                  size="xs"
                                  color="neutral"
                                  variant="ghost"
                                  :icon="markIcon"
                                  class="size-5 justify-center p-0"
                                  :aria-label="markWord"
                                />
                              </UTooltip>
                            </UDropdownMenu>
                            <UTooltip v-else :text="markWord">
                              <UIcon :name="markIcon" class="size-4" :class="{ 'text-success': mark === 'read' }" :data-send-read="mark === 'read' || undefined" :aria-label="markWord" role="img" />
                            </UTooltip>
                          </span>
                        </template>
                      </RoomMetaLine>
                    </div>
                  </div>
                </div>
              </template>
            </UChatMessage>
          </div>
        </div>
      </div>
    </div>
  </UContextMenu>
</template>

<script setup lang="ts">
import { useOwnPhoto } from "~/domain/account-switches";
import { messageQuotes } from "~/domain/passage-quotes";
import { QUOTE_SELECTING } from "~/domain/quote-selecting";
import { useQuoteSources } from "~/domain/quote-sources";
import { previewLinks } from "#shared/links";
import { secretRequestOfLink } from "#shared/secret-kinds";

import { fileSizeText } from "#shared/file-sizes";
import { carryFiles, carryReason, undeliveredTitle } from "#shared/not-carried";
import { keepFitted } from "~/domain/bubble-fit";
import { chipLook } from "~/domain/chips";
import { quoteGroups, senderIdentity } from "~/domain/room";
import { messageMenu, reactionStrip } from "~/domain/messagemenu";
import { mineReaction } from "~/domain/message-acts";
import { mediaUrl } from "~/domain/player";
import type { ChipState } from "~/domain/voice-chip-player";
import { asideSlide, bubbleLook, choosingMotion, nameColour, playable, sendMark, sideLayout, wordsWrap } from "~/domain/room";
import { secretRequestsOf, useConsoleBases, useSecretRequest } from "~/domain/secret-form";
import { releaseFocusOutside } from "~/domain/tapfocus";
import { playClock } from "bmo-ui/app/domain/player";
import { clockUnder, formatStamp } from "bmo-ui/app/domain/time";

import type { ContextMenuItem, DropdownMenuItem } from "@nuxt/ui";
import type { ExactMessageId, MessageAttachment, Quote, TelegramButton } from "#shared/types";
import type { FeedItem, RunPlace, SendMark } from "~/domain/room";

interface Props {
  item: FeedItem;
  // Which room this row is in.
  chatId: number;
  selecting: boolean;
  selected: boolean;
  // Whether this row is the one a quote just brought into view, marked for a moment.
  flashed: boolean;
  // Whether the reader asked to quote a part of this message: its words take a finger's hold as the browser's own
  // selection, so a part can be chosen without entering choosing first.
  quoting?: boolean;
  // Whether this row is the one the feed hands the keyboard. The rows are peers: one of them
  // is the tab stop and the arrows move between them, rather than every message being a stop.
  roving: boolean;
  // Where the row stands in its sender's run: the first carries the name, the last the tail.
  place: RunPlace;
  // Whether the row has just arrived at the end of the room being read, and comes in rising.
  arriving?: boolean;
  // The day the row stands under, where it stands under one: a row standing at the foot under a later
  // day than its own reads its time with its date.
  day?: string;
  // Whether the reader is the platform administrator in a room he may change, who forwards any message.
  administrator?: boolean;
  // Whether the reader governs the room, whose delete the record takes on any message.
  governs?: boolean;
  // Whether the reader may write to the room: the answer and the acts on a message follow it.
  writable?: boolean;
  // Where this row's voice stands as its chip plays it; null where it does not sound.
  chip?: ChipState | null;
  // Whether a live talk is on or opening, whose microphone would hear a line played.
  talking?: boolean;
  // Whether the room has a live talk, whose voice says again an agent's line that kept no recording.
  speaks?: boolean;
}

const props = withDefaults(defineProps<Props>(), { arriving: false, quoting: false, administrator: false, governs: false, writable: false, chip: null, talking: false, speaks: false });
const ownPhoto = useOwnPhoto();

// The archived message the row stands for, which a picture, a file, a sound, a link and the words' expressions are
// read by; each of them stands only on an archived message's row, and that row always names its message.
const archivedId = computed<ExactMessageId>(() => props.item.messageId ?? "");

const consoleBases = useConsoleBases();
// The addresses that stand a preview card, a secret request's address left out as it stands its request card instead.
// A place's card is its own link, so the address in the words it stands for stands no preview card.
const links = computed(() => (props.item.place === undefined ? previewLinks(props.item.text, consoleBases.value) : []));
// The inline URL buttons Telegram attached under the message's words, each drawn as a link under its content
// (docs/web.md, the links rule).
const buttonLinks = computed<TelegramButton[]>(() => props.item.buttons ?? []);

// The requests for a secret the words carry, each pressed in place rather than followed (docs/web.md, the secret
// store section).
const secretRequests = computed(() => (props.item.pending === null ? secretRequestsOf(props.item.text, props.item.formats, consoleBases.value) : []));
const requestSecret = useSecretRequest();
const route = useRoute();
const router = useRouter();

function pressLink(event: MouseEvent): void {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  const item = link?.getAttribute("data-todo") ?? null;

  if (item !== null) {
    // A modified press is the browser's, which follows the link's own address.
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;

    event.preventDefault();
    event.stopPropagation();
    void router.push({ query: { ...route.query, todo: item } });

    return;
  }

  const href = link?.getAttribute("href") ?? null;
  const request = href === null ? null : secretRequestOfLink(href, consoleBases.value);

  if (request === null) return;

  event.preventDefault();
  event.stopPropagation();
  requestSecret(request, props.chatId, props.item.sentAt);
}
const reactions = computed(() => (props.item.deleted ? [] : (props.item.reactions ?? [])));

// A message that said nothing and carried nothing says that it is empty, in the place its words
// would have stood; one that carried a picture, a file or an inline button is that content alone,
// and a sticker standing as its emoji is that emoji alone.
// Whether the words a message deleted on its messenger still holds stand opened under its line.
const showingDeleted = ref(false);

// What the record heard in a voice note: the words, how long the recording ran in seconds, and whether it could be
// heard at all (the receiver's `docs/messages.md`). All nothing on a sound that is not a voice note.
const transcript = computed<string | null>(() => ((props.item.transcript ?? "").trim() === "" ? null : props.item.transcript!));
const voiceSeconds = computed<number | null>(() => props.item.voiceSeconds ?? null);
const voiceFailed = computed<boolean>(() => props.item.voiceState === "failed");

// Whether the row has a voice to play: its recording, or an agent's live line the talk's voice can say again.
const chipped = computed<boolean>(
  () => props.item.voiceNote !== undefined || (props.speaks && props.item.live === true && props.item.look.role === "assistant" && !props.item.deleted && props.item.messageId !== null)
);
const said = computed<boolean>(() => transcript.value !== null || voiceFailed.value);
const chipIcon = computed<string>(() => {
  if (props.chip === null) return "i-material-symbols-play-arrow";

  return props.chip === "starting" ? "i-material-symbols-progress-activity" : "i-material-symbols-stop";
});

const empty = computed<boolean>(
  () =>
    !props.item.shownText &&
    props.item.imageUrl === null &&
    (props.item.attachments ?? []).length === 0 &&
    stickerEmoji.value === null &&
    buttonLinks.value.length === 0 &&
    !said.value &&
    !chipped.value
);
// Whether the row's message stands as the card of the place it shares.
const placed = computed<boolean>(() => props.item.place !== undefined);
const worded = computed<boolean>(() => !placed.value && (props.item.shownText !== "" || empty.value));

// Whether the bubble holds only its words, with no link card, secret request, file, inline button or
// reaction that would set its width rather than the words.
const wordsOnly = computed<boolean>(
  () =>
    worded.value &&
    !(props.item.pending === null && links.value.length > 0) &&
    secretRequests.value.length === 0 &&
    filed.value.length === 0 &&
    buttonLinks.value.length === 0 &&
    reactions.value.length === 0 &&
    !said.value
);
// How wide the meta line stands at the bubble's trailing foot, which the words keep clear at the right
// of their last line and the sound player keeps clear at its trailing end.
const metaWidth = ref<number | null>(null);

// Whether the bubble holds a sound player, which sets its width (docs/web.md, the room screen's sound section); and whether
// that player is the last thing before the meta line, which the player keeps clear at its trailing end.
const voiced = computed<boolean>(() => filed.value.some(heard));
// Whether the message stands its link cards under its words.
const carded = computed<boolean>(() => props.item.pending === null && links.value.length > 0);
const playerLast = computed<boolean>(() => {
  const last = filed.value.at(-1);

  return last !== undefined && heard(last) && reactions.value.length === 0;
});
// Whether a box the meta line may not stand on closes the bubble: a card, a file's line or inline buttons. The
// bubble then keeps a row under it for the meta line. Reactions keep their own room, and a player keeps its own.
const boxLast = computed<boolean>(
  () =>
    !bare.value &&
    reactions.value.length === 0 &&
    (buttonLinks.value.length > 0 ||
      (filed.value.length > 0 ? !playerLast.value : placed.value || carded.value || secretRequests.value.length > 0))
);
// Whether the play chip is all the bubble holds besides its head, so the meta line itself gives the bubble its size.
const metaAlone = computed<boolean>(
  () =>
    chipped.value &&
    !worded.value &&
    !said.value &&
    !pictured.value &&
    !bare.value &&
    !placed.value &&
    filed.value.length === 0 &&
    links.value.length === 0 &&
    secretRequests.value.length === 0 &&
    buttonLinks.value.length === 0 &&
    reactions.value.length === 0
);

// The times a row shows, read once per message rather than on every redraw: choosing redraws every
// row as it opens and closes, and reading a time in the owner's zone is among the costliest parts of a row's drawing.
const clock = computed<string>(() => clockUnder(props.item.sentAt, props.day));
const stamp = computed<string>(() => formatStamp(props.item.sentAt));

// How the row's message moves as choosing opens and closes its column: a system line and the
// owner's own messages stand still, everything on the leading side takes the slide its run's photo
// takes, so the two move as one.
const slide = computed<string>(() => {
  if (props.item.notice || props.item.look.side === "right") {
    return "";
  }

  return asideSlide(props.selecting);
});

// Whether a finger held on this row's words selects them: in a message the reader asked to quote, or in one already
// chosen.
const textChoosable = computed<boolean>(() => props.quoting || (props.selecting && props.selected));

// Who may select the letters. A mouse may, except while choosing, when a press is the choosing; a finger may in a
// message the reader asked to quote — without entering choosing first — and in a chosen message, and its hold never
// brings up the browser's link menu anywhere else.
const letters = computed<string>(() => {
  if (props.quoting) {
    return "pointer-coarse:select-text";
  }

  if (!props.selecting) {
    return "pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]";
  }

  return textChoosable.value ? "select-none pointer-coarse:select-text" : "select-none [-webkit-touch-callout:none]";
});

const { t } = useI18n();

const bubbleClass = computed<string>(() => bubbleLook(props.item.look, props.place));

const attachments = computed<MessageAttachment[]>(() => props.item.attachments ?? []);

// The sticker the message was sent as, which stands as the picture alone outside any bubble (docs/web.md, the room screen's
// wordless messages): the message's picture where it was kept so, else the sticker file it kept, else the emoji it was sent
// for, large in the sticker's box. A sticker with none of the three stands among the files as its words.
const stickerPicture = computed<string | null>(() => (props.item.stickerPicture === true ? props.item.imageUrl : null));
const stickerFile = computed<MessageAttachment | null>(() =>
  stickerPicture.value === null ? (attachments.value.find((attachment) => attachment.kind === "sticker" && attachment.available) ?? null) : null
);
const stickerEmoji = computed<string | null>(() => props.item.stickerEmoji ?? null);
const stuck = computed<boolean>(() => stickerPicture.value !== null || stickerFile.value !== null || stickerEmoji.value !== null);

// The animations the message carried whose files are kept, each standing as a picture does.
const moving = computed<MessageAttachment[]>(() => attachments.value.filter((attachment) => attachment.kind === "animation" && attachment.available));

// The files that stand in the bubble: every one but the sticker, the sticker file its emoji stands for, and the animations
// standing as pictures.
const filed = computed<MessageAttachment[]>(() =>
  attachments.value.filter(
    (attachment) =>
      attachment !== stickerFile.value &&
      !(stickerEmoji.value !== null && attachment.kind === "sticker") &&
      !moving.value.includes(attachment) &&
      attachment.id !== props.item.voiceNote?.id
  )
);

// The chip of a live talk's voice that was not the sender's: the account it sounded like, else the number of a voice
// nobody registered; empty where the receiver showed neither.
const heardAs = computed<string>(() => {
  if (props.item.heardSpeaker !== undefined) return t("room.label.heard_speaker", { name: props.item.heardSpeaker });
  if (props.item.heardUnknown !== undefined) return t("room.label.heard_unknown", { number: props.item.heardUnknown });

  return "";
});

// Whether the bubble names its sender: the head of a run of someone else's, since the right side is
// the reader's own and needs no name.
const named = computed<boolean>(() => props.place.first && props.item.look.side === "left" && props.item.look.variant === "soft");

// What stands at the bubble's head, over a picture or the words: the name, the quote, and where a forwarded message
// came from.
const head = computed<boolean>(() => named.value || heardAs.value !== "" || headQuote.value !== null || props.item.forwarded !== undefined);

// Where the choosing mark's cell starts and the type its one line is measured in: the row's first
// line (docs/web.md, the section on choosing and copying). A system line starts the row; a bubble's first line starts
// under its inner room, the quote's own a step further in its box; a bubble that opens on no line
// keeps the words' line.
const markLine = computed<string>(() => {
  if (props.item.notice) {
    return "top-0 text-sm";
  }

  if (named.value) {
    return "top-(--chat-pad-y) text-sm leading-(--chat-meta-line)";
  }

  if (head.value) {
    return "top-[calc(var(--chat-pad-y)+var(--spacing))] text-sm";
  }

  return "top-(--chat-pad-y)";
});

// Whether the row is one picture alone, standing as Telegram stands a sticker: no bubble, name line or tail (docs/web.md,
// the room screen's wordless messages). A sticker stands in its own box; a picture or an animation in its own corners.
const bare = computed<boolean>(() => props.item.look.variant === "naked");

// The videos the message carried that the browser plays, each standing as the shared player's still.
const stills = computed<MessageAttachment[]>(() => attachments.value.filter((attachment) => attachment.kind === "video" && playable(attachment)));

// Whether the bubble holds a picture, an album, a video's still or an animation, which runs to its edges. An album's mosaic fills a
// picture's width; one picture or still stands at its own width, the bubble as wide as it unless what stands under it is
// wider, and never wider than a lone picture's widest.
const albumed = computed<boolean>(() => (props.item.album ?? []).length > 1);
const pictured = computed<boolean>(
  () => albumed.value || (props.item.imageUrl !== null && props.item.stickerPicture !== true) || stills.value.length > 0 || moving.value.length > 0
);

// A picture with nothing under it carries the meta line over its own foot; reactions are something under it, so a
// picture whose message was reacted to keeps the line below the picture, on the row the reactions stand.
const overPicture = computed<boolean>(
  () =>
    pictured.value &&
    !worded.value &&
    !said.value &&
    filed.value.length === 0 &&
    links.value.length === 0 &&
    buttonLinks.value.length === 0 &&
    reactions.value.length === 0
);

// The words and the meta line under a head or a picture: in the bubble's inner room, a small step
// under a head and the full room under a picture or at the top. A bubble-less row keeps no room and
// stands its meta line beside the sticker's foot, and a meta line over a picture is laid over it rather
// than under it. A bubble holding a sound player stands its parts in one column, so it asks for the
// width of its widest part, the player's or the words', rather than for all of them side by side.
const bodyLook = computed<string>(() => {
  if (overPicture.value) {
    return "contents";
  }

  // A body that stands a player, a link card, inline buttons or a place's card stacks its parts, so the bubble is as
  // wide as the widest of them — the words or a card's least width — rather than all of them laid end to end, as a
  // wrapping row is measured (docs/web.md, the link previews rule).
  const flow = placed.value || buttonLinks.value.length > 0 || voiced.value || said.value || carded.value ? "relative flex flex-col gap-y-(--chat-meta-gap)" : "relative flex flex-wrap items-end gap-x-2 gap-y-(--chat-meta-gap)";

  if (bare.value) {
    return "relative flex flex-wrap items-end gap-x-1 gap-y-(--chat-meta-gap)";
  }

  return `${flow} px-(--chat-pad-x) pb-(--chat-pad-y) ${head.value && !pictured.value ? "pt-(--chat-meta-gap)" : "pt-(--chat-pad-y)"}`;
});

// A bubble of words is held to the widest line they and its name or quote stand on, with the blank
// its meta line keeps at the right of the last line kept room for, so wrapping leaves no blank at
// its trailing side (docs/web.md, 「A bubble is as wide as its widest line」). The reservation is
// settled before the width is fitted, in the same update that puts in what the bubble holds, so a
// sent bubble's flight copies it at its fitted width and again whenever the room round it or what it
// holds changes size.
const bubble = useTemplateRef<HTMLElement>("bubble");
const fitted = computed<boolean>(() => !pictured.value && wordsOnly.value);
let fitting: ReturnType<typeof keepFitted> | null = null;

onMounted(() => {
  if (bubble.value !== null) {
    fitting = keepFitted(bubble.value, () => fitted.value);
    fitting.fit();
  }
});

onBeforeUnmount(() => fitting?.stop());

watch([fitted, metaWidth, () => props.item, clock], () => fitting?.fit(), { flush: "post" });


const mark = computed<SendMark | null>(() => sendMark(props.item));

// Every message carries its own time and sent mark, wherever it stands in its run (docs/web.md, the room screen's meta line section):
// a line that lands right after another of the same sender is still read for when it came.
const markShown = computed<boolean>(() => mark.value !== null);
// A sent message's check turns green once anybody read it, its words counting who did.
const markIcon = computed<string>(() => (mark.value === "sent" || mark.value === "read" ? "i-material-symbols-check" : "i-material-symbols-schedule-outline"));
const MARK_WORDS: Record<Exclude<SendMark, "failed" | "undelivered">, string> = {
  sending: "room.status.sending",
  waiting: "room.status.waiting",
  checking: "room.status.checking",
  sent: "room.status.sent",
  read: "room.status.read",
  resending: "room.status.resending"
};
const markWord = computed<string>(() =>
  t(mark.value === null || mark.value === "failed" || mark.value === "undelivered" ? "room.status.sending" : MARK_WORDS[mark.value], {
    n: props.item.readCount ?? 0
  })
);

// Why a failed message did not go, as its send answered for it: a file's own reason where it was one of several.
const failedReason = computed<string>(() => props.item.pending?.reason ?? t("common.error.not_sent"));

// A message the record holds that a chat service did not take names each such service, and is pressed for why, and
// for which of its files did not go (docs/web.md, the room screen's section on a message being sent). The files are
// one line however many a message carried, and that line breaks rather than widening the menu past the screen.
const undeliveredWord = computed<string>(() => (props.item.undelivered ?? []).map((one) => undeliveredTitle(t, one)).join(", "));
const undeliveredItems = computed<DropdownMenuItem[][]>(() => [
  ...(props.item.undelivered ?? []).map((one): DropdownMenuItem[] => [
    { type: "label", label: undeliveredTitle(t, one) },
    { type: "label", label: carryReason(t, one), class: "font-normal text-muted whitespace-normal break-words" },
    ...(carryFiles(t, one) === undefined
      ? []
      : [{ type: "label" as const, label: carryFiles(t, one)!, class: "font-normal text-muted whitespace-normal break-words" }])
  ]),
  ...(props.writable && (props.item.undelivered ?? []).some((one) => one.resend)
    ? [[{ label: t("room.action.resend"), icon: "i-material-symbols-undo", onSelect: () => emit("resend", props.item.key) }]]
    : [])
]);

// A failed message is pressed for why it did not go, and sent again or dropped from there.
const failedItems = computed<DropdownMenuItem[][]>(() => [
  [{ type: "label", label: failedReason.value }],
  [
    { label: t("room.action.resend"), icon: "i-material-symbols-undo", onSelect: () => emit("retry", props.item.key) },
    { label: t("common.action.delete"), icon: "i-material-symbols-delete-outline", onSelect: () => emit("discard", props.item.key) }
  ]
]);

// A message that waits for a bot to take it, or is being checked, waits however long that takes, and is
// pressed for what it waits on and deleted from there where the owner no longer wants it.
const heldItems = computed<DropdownMenuItem[][]>(() => [
  [{ type: "label", label: markWord.value }],
  [{ label: t("common.action.delete"), icon: "i-material-symbols-delete-outline", onSelect: () => emit("discard", props.item.key) }]
]);

// Whether a kept file stands as the sound player, which is its file line as well.
function heard(attachment: MessageAttachment): boolean {
  return attachment.kind === "audio" && playable(attachment);
}

const emit = defineEmits<{
  // What the menu on this message offers, and what a plain tap does while choosing.
  select: [key: string];
  pick: [key: string, range: boolean];
  reply: [key: string];
  // The row's chip was pressed, to play its voice or to stop it.
  voice: [item: FeedItem];
  // The reader asked to quote a part of this message: its words are opened to selection.
  quote: [key: string];
  // The reader pressed the message they had asked to quote with no words chosen in it: the asking is over and the
  // menu opens as it does on any message.
  unquote: [];
  copy: [key: string];
  copyBody: [key: string];
  copyRef: [key: string];
  // A quote pressed: the message it names is wanted in view.
  jump: [messageId: ExactMessageId];
  // Where the keyboard is in the feed, and where it is asked to go next.
  focused: [key: string];
  move: [key: string, delta: number];
  // A message that failed to go: sent once more as it stands, or given up on.
  retry: [key: string];
  discard: [key: string];
  // A message the record holds that a chat service did not take, sent to it again.
  resend: [key: string];
  // The owner's forward of the message into another room.
  forward: [key: string];
  // The reader's own acts on the message: a reaction by its emoji, a pin set or taken off, an edit of their own
  // message, and a delete of it.
  react: [key: string, emoji: string];
  pin: [key: string, on: boolean];
  edit: [key: string];
  remove: [key: string];
}>();

// Where a menu opened from the keyboard stands: just inside the row it belongs to.
const MENU_INSET_PX = 16;

// A message on its way is not one of the room's own yet — there is nothing to copy and
// nothing to choose — and while choosing, the tap on a row is the choosing itself. A row the reader
// asked to quote is mid-flow the same way: its words take the browser's own hold to be chosen, and a
// menu that hold raised would only cover the box the chosen words open.
const menuOff = computed<boolean>(() => props.selecting || props.quoting || props.item.pending !== null);

// A menu holds the keyboard while it is open and gives it back to the row it was opened on as it
// closes, which is right for everything it offers but reply: that one hands the keyboard to the box
// the answer is typed in. So the reply is started once the menu has let go, in place of the
// hand-back.
let replying = false;

const menuContent = {
  onCloseAutoFocus: (event: Event) => {
    if (replying) {
      replying = false;
      event.preventDefault();
      emit("reply", props.item.key);
    }
  }
};

// Whether the message is one of the reader's own: the side the room stands it on, which is the senders the signed-in
// person acts under (docs/web.md, 「Which messages stand on the right」).
const mine = computed<boolean>(() => props.item.look.side === "right");
// The passages a person's message quoted from the room, read out of its words under the exact line a send writes,
// whoever reads it; an agent's words and a notice stand as they were written however they look. The read only draws
// the cards: marking and changing a passage stay with the reader's own messages.
const quoteSource = useQuoteSources();
const quoteSelecting = inject(QUOTE_SELECTING, null);
const quoted = computed(() => {
  const read = props.item.look.markdown || props.item.notice ? null : messageQuotes(props.item.shownText, quoteSource.value);
  const own = props.item.quote;

  if (read === null || own === null || own.scope !== "message") return read;

  return {
    ...read,
    quotes: read.quotes.map((one) => (one.messageId === own.messageId && one.sourceText === undefined ? { ...one, sourceText: own.text, literal: own.literal } : one))
  };
});
// The passages read back, gathered under the message each came from so a source quoted twice stands once.
const readQuotes = computed(() => quoteGroups(quoted.value?.quotes ?? []));
// The quote a message answers: the whole message where it is answered. Its own passages already name a source that
// reply stands, so that reply is not repeated over them.
const headQuote = computed<Quote | null>(() => {
  const quote = props.item.quote;

  return quote === null || readQuotes.value.some((group) => group.messageId === quote.messageId) ? null : quote;
});

const menuItems = computed<ContextMenuItem[][]>(() =>
  messageMenu(
    t,
    {
      text: props.item.text,
      deleted: props.item.deleted === true,
      mine: mine.value,
      administrator: props.administrator,
      governs: props.governs,
      writable: props.writable,
      pinned: props.item.pinnedAt != null,
      reaction: mineReaction(props.item)
    },
    {
      reply: () => {
        replying = true;
      },
      quote: () => emit("quote", props.item.key),
      forward: () => emit("forward", props.item.key),
      react: (emoji: string) => emit("react", props.item.key, emoji),
      pin: (on: boolean) => emit("pin", props.item.key, on),
      edit: () => emit("edit", props.item.key),
      remove: () => emit("remove", props.item.key),
      copy: () => emit("copy", props.item.key),
      copyBody: () => emit("copyBody", props.item.key),
      copyRef: () => emit("copyRef", props.item.key),
      select: () => emit("select", props.item.key)
    }
  )
);

// The emojis at the menu's head, the reader's own marked; each pressed reacts as the menu's act does.
const strip = computed(() => reactionStrip(mineReaction(props.item), (emoji) => emit("react", props.item.key, emoji)));

// Whether the press now under way came from a finger, and whether the click it ends in was already
// spent opening the menu.
let touched = false;
let held = false;

// Every way in ends here: the menu is the trigger's own and opens where the right button
// would have opened it, so a tap, a modifier click and the keyboard say the same thing to it as
// a right click does.
function openMenu(element: HTMLElement, at: { x: number; y: number }): void {
  element.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y })
  );
}

// Whether a press is the one that gives up asking to quote and wants the menu: on the message itself, in the row asked
// to quote, with none of its words chosen.
function askedMenu(event: MouseEvent): boolean {
  if (!props.quoting || !onMessageItself(event.target)) {
    return false;
  }

  const chosen = getSelection();

  return chosen === null || chosen.isCollapsed || !(event.currentTarget as HTMLElement).contains(chosen.anchorNode);
}

// The menu stays off while the row is asked to quote, so it opens once the page has taken the asking away.
function reopenMenu(row: HTMLElement, at: { x: number; y: number }): void {
  emit("unquote");
  void nextTick(() => openMenu(row, at));
}

// What a press on the row leaves to itself: a link, a button, a picture, a card.
function onControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("button, a, [role='button']") !== null;
}

function onPointerDown(event: PointerEvent): void {
  // Cleared first: a menu opened by the right button or the keyboard leaves this standing
  // with no click of its own to spend it, and the next press must not be the one that pays.
  held = false;
  touched = event.pointerType === "touch";

  // A finger held on a row chooses it, which the feed does; the menu's own hold is kept from
  // opening the menu as well. A chosen message's words are left to the browser's own hold.
  if (touched && !textChoosable.value) {
    event.preventDefault();
  }
}

// The trigger opens the menu itself and keeps the browser's own menu away with it. A finger held
// on a row is choosing, not asking for the menu, so the browser's hold is turned away too — except
// on the words of a chosen message, where the hold is the browser's selection and copy.
function onContextMenu(event: MouseEvent): void {
  if (quoteSelecting?.value === true) {
    event.preventDefault();
    event.stopPropagation();

    return;
  }

  if (event.isTrusted && touched) {
    if (!textChoosable.value) {
      event.preventDefault();
    }

    event.stopPropagation();

    return;
  }

  if (event.isTrusted && askedMenu(event)) {
    event.preventDefault();
    reopenMenu(event.currentTarget as HTMLElement, { x: event.clientX, y: event.clientY });

    return;
  }

  // A right press is held to the message itself; the menu a tap or the keyboard opens arrives here
  // already decided, sent to the row by openMenu.
  if (menuOff.value || (event.isTrusted && !onMessageItself(event.target))) {
    event.preventDefault();

    return;
  }

  held = true;
}

// The menu answers a press on the message itself — its bubble, a picture standing with no bubble,
// or the line a notice stands as — and never the empty row beside it (docs/web.md, the room screen's message menu section).
function onMessageItself(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-bubble], [data-notice]") !== null;
}

// Enter on the row itself — not on a button inside it — is the keyboard's way in: the menu
// where there is one, and the pick while choosing.
function onEnter(event: KeyboardEvent): void {
  const row = event.currentTarget as HTMLElement;

  if (event.target !== row) {
    return;
  }

  event.preventDefault();

  if (props.selecting) {
    if (props.item.pending === null) {
      emit("pick", props.item.key, event.shiftKey);
    }

    return;
  }

  if (menuOff.value) {
    return;
  }

  const box = row.getBoundingClientRect();

  openMenu(row, { x: box.left + MENU_INSET_PX, y: box.top + MENU_INSET_PX });
}

// The rows are a list to walk with the arrows: the feed decides which one is next and puts
// the keyboard on it.
function onMove(event: KeyboardEvent, delta: number): void {
  if (event.target !== event.currentTarget) {
    return;
  }

  event.preventDefault();
  emit("move", props.item.key, delta);
}

function onClick(event: MouseEvent): void {
  // The click that ends a press is the press's own; it must not count as a tap as well.
  if (held) {
    held = false;
    event.preventDefault();
    event.stopPropagation();

    return;
  }

  if (props.selecting) {
    if (props.item.pending === null) {
      emit("pick", props.item.key, event.shiftKey);
    }

    return;
  }

  // A finger's tap on a control here takes the focus off the input box, which the press turned
  // away from the browser could not.
  if (touched && onControl(event.target)) {
    releaseFocusOutside(event.currentTarget as HTMLElement);

    return;
  }

  // A tap on the message asked to quote, where no words are chosen in it, gives the asking up and opens the menu.
  if (touched && askedMenu(event)) {
    event.preventDefault();
    reopenMenu(event.currentTarget as HTMLElement, { x: event.clientX, y: event.clientY });

    return;
  }

  // Any other tap is a finger's way into the menu, on the message itself.
  if (touched && !menuOff.value && onMessageItself(event.target)) {
    event.preventDefault();
    openMenu(event.currentTarget as HTMLElement, { x: event.clientX, y: event.clientY });

    return;
  }

  // A mac sends a context menu of its own for this and has opened the menu already; nowhere
  // else does, so the same click opens it here. A Ctrl drag choosing several passages opens none.
  if ((event.ctrlKey || event.metaKey) && quoteSelecting?.value === true) {
    event.preventDefault();
    event.stopPropagation();

    return;
  }

  if (
    !menuOff.value &&
    (event.ctrlKey || event.metaKey) &&
    !(event.target as HTMLElement).closest("button, a")
  ) {
    event.preventDefault();
    openMenu(event.currentTarget as HTMLElement, { x: event.clientX, y: event.clientY });
  }
}
</script>

<style scoped>
/* A message arriving at the end of the room rises a short way into its place, up the same axis the
   conversation glides along, and never fades: an item of a list does not (docs/web.md, 「Motion」).
   The shared length and easing are the page's own motion tokens, and a reader who asked for less
   movement sees it stand at once. */
.bubble-rise {
  animation: bubble-rise var(--bmo-motion-pop) var(--bmo-ease-enter) both;
}

@keyframes bubble-rise {
  from {
    transform: translateY(0.75rem);
  }
}

@media (prefers-reduced-motion: reduce) {
  .bubble-rise {
    animation: none;
  }
}
</style>

<style>
/* The blank the meta line keeps at the trailing foot: a strut of no width down to where the meta line stands,
   and the blank itself under it, so a box standing above keeps its whole width (docs/web.md, the room screen's
   meta line section). */
[data-meta-reserve]::before {
  content: "";
  float: inline-end;
  width: 0;
  height: var(--chat-meta-reserve-top);
}

[data-meta-float] {
  float: inline-end;
  clear: inline-end;
  width: var(--chat-meta-reserve-width);
  height: calc(var(--chat-meta-reserve-height) - var(--chat-meta-reserve-top));
}
</style>
