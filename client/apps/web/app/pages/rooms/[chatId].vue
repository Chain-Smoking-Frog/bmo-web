<template>
  <!-- Whatever moves on this screen follows the reader's motion setting. -->
  <MotionConfig reduced-motion="user">
  <!-- The top bar and the input bar lie over the conversation, which runs to the panel's top and
       foot underneath them (docs/web.md, 「The top bar and the input bar lie over the conversation」).
       What each takes is measured and handed to the conversation as room at its top and foot and as
       the scroll padding a held row and the end are kept clear of. -->
  <UDashboardPanel
    id="room"
    :ui="{
      body: `p-0 sm:p-0 pt-(--room-head) pb-[calc(var(--room-foot)+var(--room-typing)+var(--bmo-foot-lift,0px))] sm:pt-(--room-head) sm:pb-[calc(var(--room-foot)+var(--room-typing)+var(--bmo-foot-lift,0px))] ${barGrown ? 'scroll-pt-[calc(var(--room-head)+var(--room-choose))]' : 'scroll-pt-(--room-head)'} scroll-pb-[calc(var(--room-foot)+var(--room-typing)+var(--bmo-foot-lift,0px))] overscroll-none ${STABLE_GUTTER} ${TRACK_BETWEEN_BARS}`
    }"
    :style="{ '--room-head': `${headHeight}px`, '--room-choose': `${chooseHeight}px`, '--room-foot': `${footHeight}px`, '--room-typing': `${typingBand}px`, '--feed-gutter': `${feedGutter}px` }"
    @dragover.prevent="dragging = true"
    @dragleave="dragging = false"
    @drop.prevent="onDrop"
  >
    <template #header>
      <!-- The bars run to the panel's edges, so their lines meet the line beside the panel, and the
           scrollbar runs between them rather than under them. The top bar is every page's top bar —
           its height, padding, title and mark size — on the translucent ground only this room's
           bars wear. The ground and the edge are the whole bar's, so the choosing row unfolding
           under the navbar grows the bar itself; and the ground fades out a short way under the
           edge, so words passing under the bar read as going under it rather than cut.
           The bar grows by moving, never by changing size: the row stands laid out under the navbar
           all along, and the ground, its edge and its fade slide down over it from where they rest at
           the navbar's foot, by the row's own height, inside the bar's clip, which hides what stands
           above the panel and keeps the fade's room under the bar. Only a transform moves, so the
           growing is the compositor's, and of the conversation under it only the day marks stepping
           down with it are laid out again. Where the bar does not stand, nothing of it takes a
           press. -->
      <div
        ref="roomHead"
        class="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col overflow-clip pb-3"
      >
        <div ref="roomNavbar" class="pointer-events-auto relative z-10">
          <!-- The name's own box clips nothing of the button it stands as, whose hover reaches a little past its words;
               the button itself cuts the name short. -->
          <ConsoleTitleBar
            :title="title"
            :toggle="!embedded"
            :ui="{ root: 'border-b-0', title: 'min-w-0 overflow-visible!' }"
          >
            <!-- The room's picture opens whole when pressed, as a face beside a bubble does; a room
                 standing as its letter has nothing to open. It stands where every other page's mark
                 stands, at that mark's size: picture and dot together are the room's mark, not the bar's icon
                 buttons, and the marker on the cluster is what the bar's square measurement holds apart
                 (docs/web.md, 「The title bar」). The dot is the room's people's presence, a button of its
                 own on every room: its tooltip says it in words, and it opens the room's people, each with their own
                 (docs/web.md, 「Presence and typing」). Its press reaches a little past the dot, so a finger finds it. -->
            <template #leading>
              <!-- An embedded room asked for a way back hands the press to the window framing it (docs/web.md,
                   「A room embedded」). -->
              <UTooltip v-if="backAsked" :text="$t('common.action.back')">
                <UButton icon="i-material-symbols-arrow-back" color="neutral" variant="ghost" :aria-label="$t('common.action.back')" data-room-back @click="handBack" />
              </UTooltip>
              <span class="relative me-2 flex shrink-0" data-room-mark>
                <!-- The room's picture, and the press that opens it whole, stand in the one profile-photo component. -->
                <ProfilePhoto :face="roomAvatar" :name="title" size="2xs" />
                <UTooltip v-if="presenceHere.best !== null" :text="presenceLine ?? undefined" :disabled="presenceLine === null">
                  <button
                    type="button"
                    data-room-presence
                    class="absolute -end-0.5 -bottom-0.5 size-2 rounded-full ring ring-bg transition-colors before:absolute before:-inset-2 before:content-['']"
                    :class="presenceDot"
                    :aria-label="$t('room.aria.presence_open', { state: presenceLine ?? '' })"
                    @click="openInfo('members')"
                  />
                </UTooltip>
              </span>
              <RoomPictureViewer ref="pictureViewer" :chat-id="chatId" @show="showInMessage" />
            </template>

            <!-- The room's name is a button of its own, which opens the room information (docs/web.md, the room
                 screen's room information); it is cut short where the bar is short, as the name always is. -->
            <template #title>
              <UTooltip :text="$t('room_info.title.sheet')">
                <button
                  type="button"
                  class="-mx-1 min-w-0 truncate rounded-md px-1 text-start transition-colors hover:bg-elevated active:bg-accented"
                  data-room-name
                  @click="openInfo(infoTab)"
                >
                  {{ title }}
                </button>
              </UTooltip>
            </template>

            <!-- What acts on this room alone stands beside its name: its menu, what waits, the pinned button
                 and the window's time left last; the right end keeps what every screen carries. The menu
                 button's own box stands 8px from the name's end, the gap every heading row keeps between its
                 title and its button: the bar's own 4px and 4px more. On a short bar, by the bar's own width, the
                 pinned button folds into the menu and the time left to its mark, and on a narrow screen what waits
                 folds into the menu too, so the menu and the time left stand beside the name (docs/web.md, 「The
                 title bar」). -->
            <template #trailing>
              <UDropdownMenu :items="menuItems" :content="roomMenuContent">
                <UTooltip :text="$t('common.action.more')">
                  <UButton icon="i-material-symbols-more-vert" color="neutral" variant="ghost" class="ms-1" :aria-label="$t('common.action.more')" data-room-menu />
                </UTooltip>
              </UDropdownMenu>
              <!-- What is under way for this room, for the administrator and whoever governs the room (docs/web.md,
                   the room screen's list of what is under way). -->
              <RoomBackground v-if="administrator || governs" v-model:open="backgroundOpen" v-model:count="backgroundCount" :chat-id="chatId" />
              <!-- The room's pinned messages, one press a message, newest first (docs/web.md, 「What was done to a
                   message」). Only the window's time left stands after it, so the message it names changing moves no
                   button. -->
              <UTooltip v-if="pinnedShown !== null" :text="pinnedTip">
                <UButton
                  icon="i-material-symbols-keep"
                  color="neutral"
                  variant="ghost"
                  class="hidden min-w-0 @3xl/title-bar:inline-flex"
                  :aria-label="$t('room.aria.pinned_open', { n: countText(pins.length) })"
                  data-pinned-button
                  @click="stepPinned"
                >
                  <span class="max-w-48 truncate text-sm">{{ pinnedLine }}</span>
                </UButton>
              </UTooltip>
              <!-- How long the chat agent's window here has left, for as long as it is open
                   (docs/web.md, 「The window's time left stands in the top bar」). -->
              <RoomWindowClock v-if="listeningWindow !== null" :closes-at="listeningWindow.closesAt" />
              <RoomInfoSheet
                v-model:open="infoOpen"
                v-model:tab="infoTab"
                v-model:let-in="letInOpen"
                :chat-id="chatId"
                :title="title"
                :avatar="roomAvatar"
                :avatars="avatars"
                :administrator="administrator"
                :manages="manages"
                :removable="removable"
                :picture-settable="governs && roomAgent === null"
                :governs="governs"
                :federated="shownRoom?.federated === true"
                @left="void roomLeft()"
                @remove="removalOpen = true"
                @show="showInMessage"
              />
              <RoomOverlay v-if="overlayStands" v-model:open="overlayOpen" :chat-id="chatId" :title="title" />
              <RoomRemovalDialog v-if="administrator" v-model:open="removalOpen" :chat-id="chatId" :title="title" />
              <AgentSessionDialog v-model:open="sessionOpen" :ask="sessionAsk" />
            </template>
          </ConsoleTitleBar>
        </div>

        <div v-if="liveState !== 'off'" ref="roomStage" class="pointer-events-auto relative z-10">
          <RoomLiveStage :state="liveState" :taps="liveTaps" :captions="liveCaptions" :person="speaker.name" :agent="liveAgentName" />
        </div>

        <!-- While messages are being picked the bar grows downward and the choosing row unfolds in
             it (docs/web.md, 「The top bar and the input bar lie over the conversation」): the bar lies
             over the conversation, which keeps only the resting
             bar's room, so no message moves as it grows or folds. The row stands in the same column
             the feed reads in, its checkbox hanging outside it by what a row's own mark hangs out by,
             so the select-all checkbox and the marks down the rows stand on one vertical line, and
             everything in it stands on one centre line. The bar grows as the rows' choosing column
             opens and folds as it closes, one movement on the one choosing motion, so neither is
             seen waiting for the other (docs/web.md, 「Motion」). -->
        <div ref="chooseRow" class="relative" data-choose-row>
          <!-- The bar's ground, edge and fade, reaching up behind the navbar and a live talk's stage to the bar's top. The
               box moving it is the row's own height, so it rests folded at the navbar's foot by that
               height from the first frame drawn, measured by nothing. -->
          <div
            :class="[
              'absolute inset-0 transition-[translate]',
              choosingMotion,
              barGrown ? '' : '-translate-y-full'
            ]"
          >
            <div class="absolute inset-x-0 bottom-0 top-[calc(max(var(--room-head),var(--ui-header-height))*-1)] border-b border-default bg-default/75 backdrop-blur-md after:absolute after:inset-x-0 after:top-full after:h-3 after:bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--ui-bg)_75%,transparent),transparent)]" />
          </div>

          <div class="relative overflow-clip">
            <div
              :class="[
                'pe-(--feed-gutter) transition-[translate,visibility]',
                choosingMotion,
                barGrown ? 'pointer-events-auto' : 'invisible -translate-y-full'
              ]"
            >
              <!-- The find row stands where the choosing row does, the bar growing by it the same way (docs/web.md,
                   the room screen's find). -->
              <UContainer v-if="finding" class="flex min-w-0 items-center gap-2 py-2" data-find-row>
                <UInput
                  ref="findBox"
                  v-model="findQuery"
                  icon="i-material-symbols-search"
                  size="sm"
                  class="min-w-0 flex-1"
                  :placeholder="$t('room.label.find_box')"
                  :aria-label="$t('room.label.find_box')"
                  @keydown.enter.exact.prevent="stepFound(-1)"
                  @keydown.enter.shift.prevent="stepFound(1)"
                  @keydown.esc.prevent="closeFind"
                >
                  <template v-if="findCount !== ''" #trailing>
                    <span class="text-sm text-muted tabular-nums" data-find-count :data-find-shown="foundAt === null ? undefined : ''">{{ findCount }}</span>
                  </template>
                </UInput>
                <UTooltip :text="$t('room.action.find_previous')">
                  <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-keyboard-arrow-up" :aria-label="$t('room.action.find_previous')" :disabled="foundAt === null || foundAt === 0" @click="stepFound(-1)" />
                </UTooltip>
                <UTooltip :text="$t('room.action.find_next')">
                  <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-keyboard-arrow-down" :aria-label="$t('room.action.find_next')" :disabled="foundAt === null || foundAt === found.length - 1" @click="stepFound(1)" />
                </UTooltip>
                <UTooltip :text="$t('common.action.close')">
                  <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-close" :aria-label="$t('common.action.close')" @click="closeFind" />
                </UTooltip>
              </UContainer>
              <UContainer v-else class="flex min-w-0 items-center gap-2 py-2">
                <!-- The count follows the choose-all control straight on: the control already keeps
                     room past its words, which is all the step the two need. -->
                <span class="flex min-w-0 items-center">
                  <ChooseAll :class="CHOOSE_GUTTER" :keys="itemKeys" :selected="selected" @choose="chooseAll" />
                  <RollingSentence class="min-w-0 truncate text-sm text-muted" :keypath="'room.status.selected_count'" :figures="{ n: selected.size }" />
                </span>
                <span class="ms-auto flex shrink-0 items-center gap-2">
                  <UButton size="sm" icon="i-material-symbols-content-copy-outline" :label="$t('common.action.copy')" :disabled="selected.size === 0" @click="copySelected" />
                  <UButton size="sm" color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="stopSelecting" />
                </span>
              </UContainer>
            </div>
          </div>
        </div>
      </div>
    </template>

    <template #body>
      <!-- The conversation is a layer of its own, and a message flying to its place flies in it: over
           the rows, under the bars and everything else laid over the conversation (docs/web.md,
           「What arrives comes in at the end」). -->
      <UContainer ref="feed" data-flight-layer :data-tails-still="tailsStill || undefined" class="relative isolate flex-1 flex flex-col gap-4 sm:gap-6 py-4 sm:py-6">
        <!-- Messages chosen one after another stand on one band painted across the conversation's
             whole width, from the panel's edge to the scrollbar, its ground running across the room
             between them, with no room added round a bubble. The bands lie behind the rows and are
             measured off them, so a run joining or parting moves nothing. -->
        <div
          v-for="box in choiceBoxes"
          :key="box.key"
          aria-hidden="true"
          data-choice-box
          class="pointer-events-none absolute -z-10 bg-primary/10"
          :style="{ top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px` }"
        />
        <UAlert v-if="roomFeed.failure.value" color="error" variant="subtle" :description="roomFeed.failure.value" />

        <ContentSkeleton v-if="roomFeed.loadingOlder.value" listClass="flex flex-col gap-(--chat-message-gap)" :label="$t('room.status.earlier_loading')">
          <RoomMessageSkeleton />
        </ContentSkeleton>
        <!-- Where the room's line begins: the conversation's start, or how far back the chat services its past
             comes over from have handed it over (docs/web.md, 「Where a room's line begins」). The line keeps its
             height while that is asked, so nothing under it moves when it is said. -->
        <p v-else-if="lineBegins" data-line-begins class="min-h-5 text-center text-sm text-dimmed">
          {{ lineBeginsText }}
        </p>

        <ContentSkeleton
          v-if="(roomFeed.loading.value || !opened) && roomFeed.messages.value.length === 0"
          :rows="5"
          listClass="flex flex-col gap-(--chat-message-gap)"
          :label="$t('room.status.talk_loading')"
        >
          <RoomMessageSkeleton />
        </ContentSkeleton>
        <EmptyState v-else-if="days.length === 0 && !roomFeed.failure.value" :text="$t('room.status.no_messages')" />

        <!-- The way down floats over the conversation above the input (below, outside the
             scroll); the list's own way down is not used. -->
        <UChatMessages
          :should-scroll-to-bottom="false"
          :auto-scroll="false"
          :class="{ invisible: !opened }"
          :ui="{ root: 'px-0 gap-0' }"
        >
          <!-- Each day, as its senders' runs. -->
          <template v-for="entry in dayRuns" :key="entry.key">
            <!-- The date mark holds to the top under the top bar: the conversation's own top padding
                 is the bar's room, which what holds to the top already keeps clear of, and it steps
                 down with the bar's foot, on the bar's motion, while choosing grows the bar. The mark keeps the
                 same room above and below it, so it stands centred between the bubbles on either side, a run's
                 own room round its rows counted in (docs/web.md, 「The conversation's measures」). -->
            <div
              data-day-mark
              :class="[
                'sticky z-10 my-7 self-center transition-[top]',
                choosingMotion,
                barGrown ? 'top-[calc(var(--spacing)*3+var(--room-choose))]' : 'top-3'
              ]"
            >
              <RoomDayPicker :label="entry.day.label" :day="entry.day.key" @pick="jumpToDay" />
            </div>

            <template v-for="run in entry.runs" :key="run.key">
              <RoomLiveRecord
                :run="run"
                :open="liveRecordOpen(run)"
                :instant="instantRecord === run.key"
                :selecting="selecting"
                :at="run.live ? run.rows.findIndex((row) => row.key === replayAt) : -1"
                :playing="replaying"
                :talking="liveOpening || liveState !== 'off'"
                @update:open="foldLiveRecord(run, $event)"
                @toggle="toggleReplay(run)"
                @seek="replayFrom(run, $event)"
              >
                <RoomSenderRun
                  v-for="inner in run.inner ?? [run]"
                  :key="inner.key"
                  :side="inner.side"
                  :sender-name="inner.senderName"
                  :avatar="inner.notice ? undefined : inner.avatar"
                  :selecting="selecting"
                >
                  <RoomMessage
                    v-for="(item, at) in inner.rows"
                    :key="item.life ?? item.key"
                    :item="item"
                    :day="entry.day.key"
                    :place="runPlace(at === 0, at === inner.rows.length - 1)"
                    :arriving="arrivals.has(item.key)"
                    :chat-id="chatId"
                    :selecting="selecting"
                    :selected="selected.has(item.key)"
                    :quoting="quotingKey === item.key"
                    :flashed="flashKey === item.key"
                    :playing="replayAt === item.key"
                    :roving="item.key === rovingKey"
                    :administrator="manages"
                    :governs="governs"
                    :writable="writable"
                    @select="startAt"
                    @pick="pick"
                    @reply="startReply"
                    @quote="startQuote"
                    @unquote="stopQuote"
                    @copy="copyOne"
                    @copy-body="copyBody"
                    @copy-ref="copyRef"
                    @jump="jumpTo"
                    @focused="focusedKey = $event"
                    @move="moveFocus"
                    @retry="retry"
                    @discard="discard"
                    @forward="forwardMessageOf"
                    @react="reactToMessage"
                    @pin="pinMessageAsReader"
                    @resend="resendMessageAsReader"
                    @edit="editMessageOf"
                    @remove="removeMessage"
                  />
                </RoomSenderRun>
              </RoomLiveRecord>
            </template>
          </template>

          <!-- What a round at work says of itself while it works stands at the conversation's foot, under the
               day's rows and above the passing word. It is no message row: it rises and folds with its round
               alone, and nothing of the choosing, copying or answering that reaches a row reaches it
               (docs/web.md, 「What it is doing right now」). The list stands whether a round has anything to say
               or not, so a block whose round has nothing more to say folds to nothing where it stood rather than
               the list vanishing with it and the screen jumping; the conversation's rows stand gapless and the
               run keeps its own quarter step, so an empty list holds no room of its own. -->
          <MovingList tag="div" filling="unfolds" class="flex flex-col">
            <div v-for="entry in reasoningRuns" :key="entry.key" data-reasoning-run>
              <RoomSenderRun side="left" :sender-name="entry.speaker.name" :avatar="entry.avatar" :selecting="selecting">
                <RoomReasoning :line="entry.line" :open="reasoningOpenOf(entry.key)" :selecting="selecting" @update:open="foldReasoning(entry.key, $event)" />
              </RoomSenderRun>
            </div>
          </MovingList>

          <ContentSkeleton v-if="roomFeed.loadingNewer.value" listClass="flex flex-col gap-(--chat-message-gap)" :label="$t('room.status.later_loading')">
          <RoomMessageSkeleton />
          </ContentSkeleton>

          <!-- A passing word about the round stands at the conversation's foot. The word is no
               message, so it keeps room of its own from the conversation above it. -->
          <MovingList v-if="outcome !== null" tag="div" filling="unfolds" :class="['mt-4 flex flex-col items-center self-center text-center text-sm text-muted', wordsWrap]" data-passing>
            <p key="said">{{ outcomeLine(t, outcome) }}</p>
          </MovingList>
        </UChatMessages>

        <!-- Where a flight is put: the layer's last child, of no box of its own, so a flight coming
             and going leaves every row where it stood among its siblings. -->
        <div data-flight-host class="contents" />
      </UContainer>
    </template>

    <template #footer>
      <!-- The way to the end stands a small step above the input bar's top edge, its trailing edge on
           the send button's, and moves with that edge as the bar grows (docs/web.md, 「The way
           down」). It stands only while the reader stands away from the end and is not scrolling up:
           it slides up from under the bar's edge once they scroll down short of the end, and slides
           back down as they reach it, or as they scroll up again. A glide that carries the reader
           down to what arrived is not the reader standing back. It counts what arrived at the end
           while the reader stood away. The way down goes to the room's end, which a feed standing
           back in the room reads first rather than paging down to it. -->
      <div
        class="pointer-events-none absolute z-10 flex overflow-hidden px-(--chat-face-gap) pt-(--chat-face-gap) pb-(--chat-face-gap)"
        :style="{ bottom: 'calc(var(--room-foot) + var(--bmo-foot-lift, 0px))', insetInlineEnd: `calc(${feedGutter + wayDownEnd}px - var(--chat-face-gap))` }"
      >
        <Transition
          enter-active-class="transition-transform duration-(--bmo-motion-pop) ease-(--bmo-ease-enter) motion-reduce:transition-none"
          leave-active-class="transition-transform duration-(--bmo-motion-pop) ease-(--bmo-ease-exit) motion-reduce:transition-none"
          enter-from-class="translate-y-[calc(100%+var(--chat-face-gap))]"
          leave-to-class="translate-y-[calc(100%+var(--chat-face-gap))]"
        >
          <UChip v-if="wayDownShown" :show="unseen > 0" size="3xl" color="primary" class="pointer-events-auto">
            <template #content><RollingNumber :value="unseen" /></template>
            <UTooltip :text="$t('room.action.to_latest')">
              <UButton
                icon="i-material-symbols-arrow-downward"
                color="neutral"
                variant="outline"
                class="shadow-sm"
                :aria-label="$t('room.action.to_latest')"
                @click="scrollToBottom"
              />
            </UTooltip>
          </UChip>
        </Transition>
      </div>

      <!-- Who else is writing here, and the agents answering a round, floating in a band of its own over the input bar,
           or at the conversation's foot for a reader with no box (docs/web.md, 「Presence and typing」, the room's
           typing picture). -->
      <RoomTypingPicture
        :chat-id="chatId"
        :agents="agentTypists"
        class="absolute inset-x-0 z-20 h-(--room-typing) pe-(--feed-gutter)"
        :style="{ bottom: 'calc(var(--room-foot) + var(--bmo-foot-lift, 0px))' }"
        @standing="typingStanding = $event"
      />
      <!-- The foot of the room is a column that can be squeezed, and what gives way in it is the
           question stack rather than the box they type in: the foot takes whatever the conversation
           above it does not need, and on a phone with the keyboard up that can be less than the
           cards would like. It is a bar along the panel's foot, its full width with its edge over it,
           on the translucent ground the room's top bar wears, and the conversation runs on under it. It
           stands at the foot of the shell, which stands by what is visible, so a keyboard re-places it
           with the shell; while nothing overlays the window it keeps the phone's gesture bar's height
           under its padding, so its box stands above that bar and its ground runs under it (docs/web.md,
           「What floats over the screen keeps clear of the bars a phone lays over it」). -->
      <div
        v-if="writable"
        ref="composerFoot"
        data-screen-foot
        class="absolute inset-x-0 bottom-[var(--bmo-foot-lift,0px)] z-20 flex max-h-[calc(100%-var(--room-head))] min-h-0 flex-col border-t border-default pt-(--chat-bar-pad) pe-(--feed-gutter) backdrop-blur-md"
        :class="[dragging ? 'bg-elevated/75' : 'bg-default/75', overlaid ? 'pb-(--chat-bar-pad)' : 'pb-[calc(var(--chat-bar-pad)+var(--bmo-safe-bottom))]']"
      >
        <UContainer class="flex min-h-0 flex-col">
          <!-- The words they type run the box's whole width and keep each line written while they
               writes (docs/web.md, 「The top bar and the input bar lie over the conversation」). -->
          <ChatComposer
            ref="composer"
            kind="room"
            :draft-id="chatId"
            split
            inline
            :attachable="true"
            :disabled="leaving"
            :attach-limits="attachLimits"
            :label="$t('room.label.messages')"
            :placeholder="composerPlaceholder"
            :mention="mentionSources"
            :secrets="signedUser !== null"
            :adds="passageQuotes.length > 0"
            @escape="onEscape"
            @submit="send"
            @typing="typingTeller.typed"
          >
            <template #tools>
              <RoomLiveTalk v-if="sessionActs?.live" :on="liveState !== 'off'" :opening="liveOpening" :disabled="leaving" @toggle="toggleLive" />
            </template>

            <!-- What the next message answers or quotes: the whole message a reply answers and the passages chosen
                 from any, one chip each, until they are sent or dropped. -->
            <template v-if="replyTarget !== null || passageQuotes.length > 0 || liveState !== 'off'" #lead>
              <RoomLiveStatus v-if="liveState !== 'off'" :state="liveState" :times="liveTimes" :speaker="liveSpeaker" @speaker="toggleLiveSpeaker" @stop="stopLive" @latest="scrollToBottom" @jump="jumpTo" />
              <RoomQuoteChips v-if="replyTarget !== null || passageQuotes.length > 0" v-model:quotes="passageQuotes" :reply="replyTarget" @jump="jumpTo" @cancel-reply="cancelReply" />
            </template>
          </ChatComposer>
        </UContainer>
      </div>
    </template>
  </UDashboardPanel>
  </MotionConfig>

  <!-- What a job stopped to ask the owner, in a window over his own chat rather than in the foot of it, so neither the
       conversation nor the box he writes in gives up height to it (docs/web.md, 「The questions window」). It is his own
       chat that a question is put to, so it stands here and only here: the queue beside this room is where the work is
       read. It first stands within the conversation, under the top bar and over the input bar, for the owner's login alone,
       who alone answers it: another administrator reading his chat sees no window. It is stood up once the input bar is
       drawn, since its first place is read from the conversation's top bar and input bar, and placed before them it
       would stand against the whole screen, over the question bar. -->
  <QuestionWindow v-if="questionsHere && writable" :area="questionArea" :foot="footHeight" />

  <!-- A message the reader's own edited: its words in a box, saved to the record (docs/web.md, the room screen's
       message menu). -->
  <!-- Words chosen in a bubble quoted with words of the reader's own, and the marks every quoted passage leaves
       (docs/web.md, the room screen's section on quoting passages). -->
  <RoomQuoting v-if="writable" v-model:quotes="passageQuotes" :root="feedRef?.$el" :items="items" @send="sendQuote" @rewrite="rewriteQuote" @close="stopQuote" />

  <RoomMessageEditDialog v-model:open="editingOpen" :text="editing?.text ?? ''" :description="editing?.senderName ?? ''" :save="saveEdit" />

  <!-- A message the owner forwards into another room: the rooms it can go into, a search over their names, and the
       record's answer opening the copy (docs/web.md, the room screen's message menu). -->
  <RoomForwardDialog v-model:open="forwardingOpen" :rooms="forwardingRooms" :description="forwardingDescription" :forward="saveForward" />


</template>

<script setup lang="ts">
import { MotionConfig } from "motion-v";

import { countText } from "~/domain/numbers";
import { roomMayWrite, useAdministrator, useSignedUser } from "~/domain/access";
import { keepDialogFocus } from "~/domain/menu-focus";
import { roomSessionItems } from "~/domain/agent-session";
import { useRoomClear } from "~/domain/room-clear";
import { mentionCandidates, mentionedWords } from "~/domain/mentions";
import { useSectionAccess, useSectionAccessReady } from "~/domain/section-access";
import { useInitialRead } from "bmo-ui/app/domain/loading";
import { useLiveRecordPlayer } from "~/domain/live-record-player";
import { useLiveTalk } from "~/domain/live-talk-room";
import { POLL_INTERVAL_MS } from "#shared/config";
import { controlLine, useControlStatus } from "~/domain/control";
import { actNotCarried, carryReason } from "#shared/not-carried";
import { messageOfQuery, roomRoute } from "#shared/paths";
import { screenKey } from "~/domain/route-key";
import { agentLabel, agentNameLabel, bmoLabel, otherAnswererOf, roomTitle } from "~/domain/agents";
import { chatAgent } from "#shared/agent-names";
import { useAgentCatalogue } from "~/domain/catalogue";
import { attachmentBody } from "~/domain/attachments";
import { roomFace, useAgentAvatars } from "~/domain/agent-face";
import { avatarFor, hueNamed } from "~/domain/avatars";
import { followBottom } from "~/domain/bottom";
import { flightTiming, riseOutOf } from "~/domain/flight";
import { measurePicture, messagePicture, releaseStandIn, rememberShape, shapeOf, standIn } from "~/domain/picture-shapes";
import { readsFromFirstLine } from "~/domain/first-line";
import { loadMarkdownRenderer } from "~/domain/markdown-load";
import { useFootInView, useOverlaid } from "~/domain/overlay";
import { keepPlace } from "bmo-ui/app/domain/fullscreen";
import { useReadMarks } from "~/domain/read-marks";
import { useHeldRoomList, useNewestReads } from "~/domain/room-list";
import { moveRoomDraft, useComposerCall } from "~/domain/drafts";
import { carriedBox, carryBox, movedRoom, roomMissing, roomMovedTo } from "~/domain/room-move";
import { removalOffered, removedRoom } from "~/domain/room-removal";
import { ROOM_BACK_MESSAGE, asksBack, asksEmbedded } from "~/domain/room-embed";
import { copyText } from "~/domain/copy";
import { bodyOf, copyChipsOf, messageRef, reportOf } from "~/domain/room-copy";
import { failureText } from "bmo-ui/app/domain/errors";
import { deleteMessage as deleteOwnMessage, editMessage as editOwnMessage, forwardMessage as forwardCopy, mineReaction, pinMessage, reactTo, readPins as loadPins, resendMessage } from "~/domain/message-acts";
import { ROUND_ENDED, useBotEvents, useLiveRefresh, useRoomRun } from "~/domain/events";
import { firstOpening, handedLines, secretRequestsOf, useConsoleBases, useSecretForm, useSecretRequest, useSecretSaved } from "~/domain/secret-form";
import { useDragSelect } from "bmo-ui/app/domain/dragselect";
import { useIsland } from "bmo-ui/app/domain/island";
import { useConfirm } from "~/domain/confirm";
import { homedJudgements, judgementsByMessage } from "~/domain/judgements";
import { CHOOSE_GUTTER, chosenRuns } from "bmo-ui/app/domain/chooseall";
import { NARROW_MAX_PX, STABLE_GUTTER, useNarrow, useScrollGutter } from "bmo-ui/app/domain/screen";
import { useTitleBarShort } from "~/domain/title-bar";
import { stepsLanded, useBackClose } from "bmo-ui/app/domain/layers";
import { ROOM_PICTURES } from "~/domain/gallery";
import { QUOTE_ORIGINS, useQuoteOrigins } from "~/domain/quote-origins";
import { QUOTE_SELECTING } from "~/domain/quote-selecting";
import { isBackEscape } from "bmo-ui/app/domain/overlays";
import {
  echoedKeys,
  graceEndsAt,
  heldMessages,
  keyChecks,
  landedPictures,
  nextSend,
  outboxOf,
  previewsOf,
  sendOutcome,
  sendRetryMs,
  settledKeys,
  standingKeys,
  withChecking,
  withFailed,
  withKeyOutcome,
  withResending,
  withSent,
  withWaiting,
  without
} from "~/domain/outbox";
import { outboxStore } from "~/domain/outbox-store";
import { messageQuotes, quotedMessage, rewrittenQuote } from "~/domain/passage-quotes";
import { useQuoteSources } from "~/domain/quote-sources";
import {
  answererTypists,
  archivedRows,
  atFoot,
  agentAvatar,
  botAvatar,
  botSpeaker,
  bubbleLook,
  choosingMotion,
  copyItemOf,
  deletedBody,
  groupDays,
  identitySeed,
  keptRows,
  ownSpeaker,
  pendingItems,
  runFeedKey,
  runPlace,
  senderIdentity,
  senderRuns,
  roundAnswer,
  useRoomFeed,
  withLives,
  wordsWrap
} from "~/domain/room";
import { SCROLL_BOTTOM_THRESHOLD_PX, SCROLL_TOP_THRESHOLD_PX } from "~/domain/polling";
import { formatClock, toUnixSeconds, useNowSeconds } from "bmo-ui/app/domain/time";
import { presenceWords, roomPresence, TYPING_BAND_PX, typingAnswerers, usePresence, useTyping, useTypingTeller } from "~/domain/presence";
import { imageUrl } from "~/domain/urls";
import { outcomeLine, roundSaid } from "~/domain/working";
import { useRoomWindow } from "~/domain/room-window";
import { clearFound, markFound, steppedHit } from "~/domain/room-find";
import { scrollWithin } from "bmo-ui/app/domain/scroll-within";

import type { ArchivedMessage, ExactMessageId, Judgement, OwnerChat, Quote, RoomDayStart, RoomHits, SendOutcomeRecord, SentAttachments, SentMessage } from "#shared/types";
import type { AvatarProps, DropdownMenuItem } from "@nuxt/ui";
import type { AgentSessionAsk } from "~/domain/agent-session";
import type { WindowFrame } from "bmo-ui/app/domain/floating-window";
import type { ComposedMessage, PickedFile } from "~/domain/attachments";
import type { RoomInfoTab } from "~/domain/room-info";
import type { RunState } from "~/domain/events";
import type { LandedPicture, OutboxItem, SendOutcome } from "~/domain/outbox";
import type { PassageQuote } from "~/domain/passage-quotes";
import type { ArchivedItem, DayGroup, FeedItem, SenderRun, Speaker } from "~/domain/room";
import type { MentionAgent, MentionPerson } from "~/domain/mentions";
import type { ComposerTray } from "~/domain/room-move";
import type { AttachLimits, MessageAct, PinnedMessage, RoomAnswerers, RoomEntry, RoomFileLimit, RoomGovernance, RoomHead, RoomMentionable, RoomOverlay, RoomPast, RoomSessionActs } from "#shared/types";
import type { Point } from "~/domain/flight";

// Another room is another screen; the rest of the address is not the room's, and a message it names is
// gone to where the room stands (docs/web.md, 「Room screen」).
definePageMeta({ key: (route) => screenKey(route, []), member: true });

const feedRef = useTemplateRef<{ $el?: HTMLElement }>("feed");

// What keeps the reader at the end of the feed when the feed's end moves under them.
let bottom: ReturnType<typeof followBottom> | null = null;
// What hands the feed's own place to the full screen hold for as long as the room stands.
let releaseFullscreen: (() => void) | null = null;

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const island = useIsland(t);
const askFirst = useConfirm();

// A member reads the conversation; writing to it follows the rooms section's write, and its session
// information and the bar's tools are the administrator's (docs/web.md, 「Access」).
const administrator = useAdministrator();
// A reader with a user of their own holds a secret space, so the clip hands their secrets.
const signedUser = useSignedUser();
const access = useSectionAccess();
const accessReady = useSectionAccessReady();

const chatId = Number(route.params.chatId);
const embedded = asksEmbedded(route.query.embed);
// Read anew as they change: the framing window moves the page to another query of the same room.
const backAsked = computed(() => embedded && asksBack(route.query.back));
// The hue the framing screen keeps for this room's letter face (docs/web.md, 「A room embedded」).
const handedHue = computed(() => (embedded ? hueNamed(route.query.color) : undefined));

function handBack(): void {
  window.parent.postMessage({ kind: ROOM_BACK_MESSAGE }, window.location.origin);
}

const roomFeed = useRoomFeed(t, chatId, () => void followMove());
const quoteOrigins = useQuoteOrigins(chatId, roomFeed.messages);
const { state: liveState, opening: liveOpening, times: liveTimes, captions: liveCaptions, taps: liveTaps, speaker: liveSpeaker, toggleSpeaker: toggleLiveSpeaker, toggle: toggleLive, stop: stopLive, heard: liveHeard } = useLiveTalk(chatId, t);

watch(roomFeed.messages, liveHeard);

const { current: replayAt, playing: replaying, play: playReplay, pause: pauseReplay, resume: resumeReplay, stop: stopReplay } = useLiveRecordPlayer(chatId);

watch(
  () => liveOpening.value || liveState.value !== "off",
  (talking) => {
    if (talking) stopReplay();
  }
);

const { data: listedRooms, status: roomsStatus } = useHeldRoomList();
// The counts as the sidebar shows them, so the room opens at the first message unread by the newest count.
const rooms = useNewestReads(listedRooms);
const roomsInitial = useInitialRead(roomsStatus);
// The room's own head, which answers before the room list and for a room the list never holds (docs/web.md, 「Room
// screen」). The list's line stands over it, being read again on the room's news.
const { data: headRead, status: headStatus } = useFetch<RoomHead | null>(`/api/rooms/${chatId}/head`, { key: `room-head:${chatId}`, lazy: true, server: false, default: () => null });
const headInitial = useInitialRead(headStatus);
const shownRoom = computed(() => rooms.value.find((room) => room.chatId === chatId) ?? headRead.value);
// Whether the reader may change this room at all: every room but another account's private room or a sealed one,
// which the administrator reads alone and which stands read-only for him as for a reader whose rooms section only
// reads (docs/web.md, 「Access」). Until the head or the list says, the room stands read-only, so nothing is offered
// that the routes would refuse; a room neither names is judged by the routes alone.
const roomWritable = computed<boolean>(() => shownRoom.value?.writable ?? (!headInitial.value && !roomsInitial.value));
const writable = computed<boolean>(() => roomWritable.value && roomMayWrite(access.value, administrator.value, accessReady.value));
// What the administrator changes of a room as its administrator, its pin, its providers and mode and a forward of any
// message, stands where he may change the room.
const manages = computed<boolean>(() => administrator.value && roomWritable.value);
// Whether the reader governs the room, as the receiver judges it (docs/web.md, 「Access」): the delete of any message and
// the room's picture stand by it for anyone who writes here, and the removal for the administrator alone. Until it is
// read nobody governs, so no control stands that the receiver would refuse.
const { data: governance } = useFetch<RoomGovernance>(`/api/rooms/${chatId}/governance`, { key: `room-governance:${chatId}`, lazy: true, server: false, default: () => ({ governs: false }) });
const governs = computed<boolean>(() => governance.value.governs && writable.value);
const removable = computed<boolean>(() => removalOffered(manages.value && governs.value, shownRoom.value));

const { control, link: controlState, reachable, read: readControl } = useControlStatus();

// Whose room this is and whose senders are the signed-in person's own, answered by this app itself and carried in the
// page's own payload, so a refresh has them before the first render rather than a round trip later: the side every
// message stands on hangs on it.
const { data: owner } = useFetch<OwnerChat>("/api/owner", {
  key: "owner",
  default: () => ({ chatId: null, senderId: null, senders: [], administrator: false, questions: false, questionRoom: null, name: null })
});
// What has been handed to the bot and is not standing in the archive yet: it is in the feed
// from the moment send is pressed, marked as on its way.
const outbox = ref<OutboxItem[]>([]);
// The same lines kept in this browser, so a reload or a closed tab loses none of them (docs/web.md,
// the room screen's section on what the browser keeps). Every change of the lines is written there by a
// reader who writes here; nothing is kept for a member who only reads.
const keptOutbox = outboxStore();

// Whether the room was given another number and this screen is on its way there (followMove): the box takes nothing
// more, and what the lines come to is the next screen's to keep.
const leaving = ref(false);

watch(outbox, (items) => {
  if (writable.value && !leaving.value) {
    void keptOutbox.save(chatId, items);
  }
});
// Whether something is being dragged over the room. The box itself holds the words and files.
const dragging = ref(false);
const selecting = ref(false);
const selected = ref<Set<string>>(new Set());
// Where a range starts: the last message picked up by hand.
const anchor = ref<string | null>(null);
// The message the next send answers, and the row a pressed quote has just brought into view.
const replyTarget = ref<Quote | null>(null);
// The row whose words the reader asked to quote: a finger's hold there is the browser's own selection rather than
// choosing, so a part can be picked without entering choosing first (docs/web.md, the room screen's section on quoting
// passages).
const quotingKey = ref<string | null>(null);
// The passages quoted to go with the next message, kept for the room while the console stands (docs/web.md, the room
// screen's section on quoting passages).
const passageQuotes = useState<PassageQuote[]>(`room-quotes:${chatId}`, () => []);
const quoteSelecting = ref(false);
const quoteSource = useQuoteSources();
const flashKey = ref<string | null>(null);
const composer = useTemplateRef<{ focus: () => void; attach: (files: File[]) => void; clear: (options?: { keepPreviews?: boolean }) => void; handOver: () => ComposerTray; takeOver: (tray: ComposerTray) => void }>("composer");

// A reply to a notice seeded this room's draft and asks for its box: the keyboard goes there once the box stands, the
// caret after the line the press put in, and the ask is let go (docs/web.md, 「The side panel」).
const composerCall = useComposerCall();

watch(
  [composerCall, () => composer.value],
  ([called, box]) => {
    if (called !== chatId || box === null) return;

    composerCall.value = null;
    box.focus();
  },
  { immediate: true, flush: "post" }
);
const composerFoot = useTemplateRef<HTMLElement>("composerFoot");

// What the box says while it holds nothing: the drop hint under a drag; for the administrator, the bot's
// own line where it does not answer; and for a member who writes here, the plain label, since what the bot
// answers is not read for a member.
const composerPlaceholder = computed<string>(() => {
  if (administrator.value && !reachable.value) return controlLine(t, controlState.value);
  if (dragging.value) return t("room.placeholder.drop_here");

  return t("room.label.messages");
});

// The input bar holds itself inside what is visible, whatever the browser lays over the page's foot (docs/web.md,
// 「Layout fundamentals」).
useFootInView(composerFoot);
const roomHead = useTemplateRef<HTMLElement>("roomHead");
const roomNavbar = useTemplateRef<HTMLElement>("roomNavbar");
// A live talk's stage, which the conversation keeps room for under the bar.
const roomStage = useTemplateRef<HTMLElement>("roomStage");

// Whether a keyboard overlays the foot of the window, where the input bar keeps no room for the gesture
// bar the keyboard stands over.
const overlaid = useOverlaid();

// What the bars floating over the conversation take of its top and foot, which the conversation
// keeps as room at its top and foot and as the scroll padding a held row and the end keep clear of.
const headHeight = ref(0);
const footHeight = ref(0);
const chooseRow = useTemplateRef<HTMLElement>("chooseRow");
const chooseHeight = ref(0);

// Whether the reader stands away from the room's end — scrolled back, held at a long answer's first
// line, or reading a stretch of the room that stops short of its end — which is when the way down
// stands. The follower says so for the scroll, and never while its own glide is carrying the reader.
const awayFromEnd = ref(false);
const standingAway = computed<boolean>(() => awayFromEnd.value || roomFeed.newer.value);

// Which way the reader last scrolled, and the way down stands only while they are not going up:
// it goes as they scroll up and comes back as they scroll down short of the end. A reader who has
// not scrolled since standing away — brought there by a quote or a date — sees it at once.
const scrolledUp = ref(false);
const wayDownShown = computed<boolean>(() => standingAway.value && !scrolledUp.value);

// How many messages arrived at the end while the reader stood away, counted on the way down.
const unseen = ref(0);

watch(standingAway, (away) => {
  if (!away) {
    scrolledUp.value = false;
    unseen.value = 0;
  }
});

// How far the send button's trailing edge stands in from the panel's, which the way down's own
// trailing edge keeps; a room with no input keeps the container's own side room.
const wayDownEnd = ref(16);

// The owner's words standing as the input box stood, for the frame before their row takes its box
// over; and the rows flying out of the input box, with how they fly.


// The rows that have just arrived at the end of the room being read, which come in rising. Nothing
// stands as arrived before the room has taken its opening place (opened, below).
const arrivals = ref<ReadonlySet<string>>(new Set());
// Whether the rows' tails take their new places at once: while the room opens or is read back, not as
// it takes a round's arrivals.
const tailsStill = ref(true);
const ARRIVALS_AT_ONCE = 5;

// The room the feed's scrollbar takes, kept at the bar's trailing edge as well, so the column the
// bar's contents stand in is the column the feed's rows stand in and the choosing marks line up.
const feedGutter = useScrollGutter(scroller);

// The bars run over the gutter to the panel's edge, so the scrollbar's track is shortened by each
// bar's height and runs between them. Only a scrollbar drawn from the WebKit parts has a track to
// shorten, and those parts are drawn only where the standard scrollbar properties stand at auto, so
// they are reset in the browsers that have the parts and nowhere else, as important since the
// console's own setting of them stands outside every layer; the parts wear the console's own thin
// look (main.css). A touch screen keeps its own scrollbar, which lies over the feed and takes no
// room, where the parts would draw one that takes a gutter.
const TRACK_BETWEEN_BARS = [
  "pointer-fine:supports-[selector(::-webkit-scrollbar)]:[scrollbar-width:auto]!",
  "pointer-fine:supports-[selector(::-webkit-scrollbar)]:[scrollbar-color:auto]!",
  "[&::-webkit-scrollbar-track]:mt-(--room-head)",
  "[&::-webkit-scrollbar-track]:mb-(--room-foot)"
].join(" ");

// How long a row a quote brought into view stays marked.
const FLASH_MS = 1600;
// Where the keyboard stands in the feed. The rows are peers, so the feed is one tab stop and
// the arrows walk it; with nothing focused yet that stop is the newest message.
const focusedKey = ref<string | null>(null);

// What the bot is doing in this room right now.
const { runs, running, current, outcome } = useRoomRun(chatId, {
  onJudgement: (judgement: Judgement) => roomFeed.addLiveJudgement(judgement),
  onSettled: () => settle(),
  // A round that sent its answer stands its row until that answer is in the feed, found as its row finds it.
  answered: (run: RunState) => roundAnswer(run, (otherAnswererOf(run.speaker) ?? botSpeaker(roomFeed.messages.value)).id, roomFeed.messages.value) !== undefined
});

// The room's pinned messages as the receiver lists them (docs/web.md, 「What was done to a message」), newest pin
// first: read when the room opens, when the record says a message changed and after a pin is set or taken off, so the
// button steps through the room's pins rather than through the stretch the feed happens to hold.
const pins = ref<PinnedMessage[]>([]);
const pinnedAt = ref(0);
const pinnedShown = computed(() => (pins.value.length === 0 ? null : pins.value[pinnedAt.value % pins.value.length]!));
const pinnedLine = computed(() => (pinnedShown.value?.text ?? "").split("\n").find((line) => line.trim() !== "")?.trim() ?? t("room.label.pinned"));
const pinnedTip = computed(() =>
  pins.value.length > 1 ? t("room.label.pinned_of", { at: countText((pinnedAt.value % pins.value.length) + 1), n: countText(pins.value.length), words: pinnedLine.value }) : pinnedLine.value
);

async function readPins(): Promise<void> {
  try {
    pins.value = await loadPins(chatId);
  } catch {
    // The button stands beside the room, not in it: a read that fails leaves the button as it stood.
  }
}

async function stepPinned(): Promise<void> {
  const shown = pinnedShown.value;

  if (shown === null) return;

  pinnedAt.value = (pinnedAt.value + 1) % pins.value.length;
  await jumpTo(shown.messageId);
}

// The reader's own act on a message, through this app's server to the receiver (docs/web.md, the room screen's
// message menu): the record keeps it and the room reads that one row again, which is the same path the record's
// `message-changed` news takes, so the row is never drawn from what the screen sent. A refusal is said in the pack's
// sentence for the receiver's code.
function itemOf(key: string): ArchivedItem | undefined {
  return items.value.find((held): held is ArchivedItem => held.key === key && held.messageId !== null);
}

// An act the record keeps that a chat service of the room did not take is said with why, since the people reading the
// message there see it as it was.
function sayNotCarried(act: MessageAct): void {
  const held = act.notCarried ?? [];

  if (held.length === 0) return;

  island.say({
    title: actNotCarried(t, held),
    description: [...new Set(held.map((one) => carryReason(t, one)))].join("\n"),
    tone: "warning"
  });
}

async function reactToMessage(key: string, emoji: string): Promise<void> {
  const item = itemOf(key);

  if (item === undefined) return;

  try {
    sayNotCarried(await reactTo(chatId, item.messageId, emoji, mineReaction(item) !== emoji));
    await roomFeed.catchUp(item.messageId);
  } catch (error) {
    island.fail(error, t("room.error.reaction_failed"));
  }
}

async function pinMessageAsReader(key: string, on: boolean): Promise<void> {
  const item = itemOf(key);

  if (item === undefined) return;

  try {
    sayNotCarried(await pinMessage(chatId, item.messageId, on));
    await roomFeed.catchUp(item.messageId);
    await readPins();
  } catch (error) {
    island.fail(error, t("room.error.pin_message_failed"));
  }
}

async function resendMessageAsReader(key: string): Promise<void> {
  const item = itemOf(key);

  if (item === undefined) return;

  try {
    await resendMessage(chatId, item.messageId);
    await roomFeed.catchUp(item.messageId);
  } catch (error) {
    island.fail(error, t("room.error.resend_failed"));
  }
}

// The message being edited, and the box it is edited in. The box is asked for the words it stands on and answers
// whether the record took them, so a refusal is said inside it rather than over the room.
const editing = ref<ArchivedItem | null>(null);
const editingOpen = computed<boolean>({
  get: () => editing.value !== null,
  set: (open: boolean) => {
    if (!open) editing.value = null;
  }
});

function editMessageOf(key: string): void {
  const item = itemOf(key);

  if (item !== undefined && item.deleted !== true) {
    editing.value = item;
  }
}

async function saveEdit(text: string): Promise<string | null> {
  const item = editing.value;

  if (item === null) return null;

  try {
    await editRow(item, text);

    return null;
  } catch (error) {
    return failureText(error, t("room.error.edit_failed"));
  }
}

// A row's message given new words, the row read again after: the path the record's news takes.
async function editRow(item: { messageId: ExactMessageId }, text: string): Promise<void> {
  sayNotCarried(await editOwnMessage(chatId, item.messageId, text));
  await roomFeed.catchUp(item.messageId);
}

// A delete is asked for first in a dialog, as every destructive act of the console is, and the record clears
// the words and keeps where the message stood.
async function removeMessage(key: string): Promise<void> {
  const item = itemOf(key);

  if (item === undefined) return;

  const taken = await askFirst({
    title: t("room.message.delete_ask"),
    body: deletedBody(t, item),
    confirm: t("common.action.delete")
  });

  if (!taken) return;

  try {
    sayNotCarried(await deleteOwnMessage(chatId, item.messageId));
    await roomFeed.catchUp(item.messageId);
  } catch (error) {
    island.fail(error, t("room.error.delete_failed"));
  }
}

// The message being forwarded, and the rooms it can go into: every room the console lists but the one it stands in,
// each under the name the console shows it by. The copy is the record's, so the screen opens it where it went.
const forwarding = ref<ArchivedItem | null>(null);
const forwardingOpen = computed<boolean>({
  get: () => forwarding.value !== null,
  set: (open: boolean) => {
    if (!open) forwarding.value = null;
  }
});
// A message goes into no room the reader may not change.
const forwardingRooms = computed(() => rooms.value.filter((room) => room.chatId !== chatId && room.writable !== false).map((room) => ({ chatId: room.chatId, title: roomTitle(t, rooms.value, room.chatId) })));
const forwardingDescription = computed<string>(() => {
  const item = forwarding.value;

  if (item === null) return "";

  const said = item.text.split("\n").find((line) => line.trim() !== "")?.trim() ?? "";

  return said === "" ? item.senderName : `${item.senderName} · ${said}`;
});

function forwardMessageOf(key: string): void {
  const item = itemOf(key);

  if (item !== undefined && item.deleted !== true) {
    forwarding.value = item;
  }
}

async function saveForward(to: number): Promise<string | null> {
  const item = forwarding.value;

  if (item === null) return null;

  try {
    const copy = await forwardCopy(chatId, item.messageId, to);

    island.say({
      title: t("room.message.forwarded", { room: roomTitle(t, rooms.value, copy.room) }),
      to: `/rooms/${copy.room}?at=${copy.messageId}`
    });

    return null;
  } catch (error) {
    return failureText(error, t("room.error.forward_failed"));
  }
}

// The room's verdicts by the message they stand under, wherever the gate filed it (docs/web.md, the room screen's
// verdicts).
const judgementIndex = computed(() => judgementsByMessage(homedJudgements(roomFeed.messages.value, roomFeed.judgements.value)));

// The room's own name, as every screen calls it, and the picture the receiver keeps for it; an agent's private room is
// its agent's name and face (docs/web.md, 「An agent's private room stands as its agent」).
const title = computed<string>(() => shownRoom.value?.title ?? (headInitial.value || roomsInitial.value ? t("room.status.room_loading") : roomTitle(t, rooms.value, chatId)));
// The pictures the reader sees, every chat agent's face laid in (docs/web.md, 「Profile photos」).
const avatars = useAgentAvatars();
const roomAgent = computed<string | null>(() => shownRoom.value?.agent ?? null);
const roomAvatar = computed(() => roomFace(avatars.value, { chatId, title: title.value, agent: roomAgent.value }, handedHue.value));
// The room's people's presence, on the head's picture and in words (docs/web.md, 「Presence and typing」).
const presenceHeld = usePresence();
const { now: presenceNow } = useNowSeconds(60_000);
const presenceHere = computed(() => roomPresence(presenceHeld.value.get(chatId), signedUser.value));
// The head's dot in the colour of its state, a step lighter under the pointer and lighter again pressed.
const presenceDot = computed<string>(() =>
  presenceHere.value.best === "away" ? "bg-warning hover:bg-warning/75 active:bg-warning/60" : "bg-success hover:bg-success/75 active:bg-success/60"
);
const presenceLine = computed<string | null>(() => presenceWords(t, presenceHere.value, presenceNow.value * 1000));

// Every picture of the feed opens in the room's own viewer, which walks the whole room's pictures.
const pictureViewer = useTemplateRef<{ show: (messageId: ExactMessageId, title: string, place?: number) => Promise<void> }>("pictureViewer");

provide(ROOM_PICTURES, {
  open: (messageId: ExactMessageId, named: string, place?: number) => void pictureViewer.value?.show(messageId, named, place)
});
provide(QUOTE_ORIGINS, quoteOrigins);
provide(QUOTE_SELECTING, quoteSelecting);

// The viewer's and the room information's show-in-message: the message the picture or the file went out in, once
// what stood over the screen has closed and its step in the history has been taken back, brought into view and
// marked as a quote's is.
async function showInMessage(messageId: ExactMessageId): Promise<void> {
  infoOpen.value = false;
  await nextTick();
  await stepsLanded();
  await jumpTo(messageId);
}


// Whether this room is a group, where the chat agent listens through its window and passes rounds over without
// a word (docs/web.md, 「The window's time left stands in the top bar」); none until the room's head says so.
const group = computed<boolean>(() => headRead.value?.oneToOne === false);
const listeningWindow = useRoomWindow(chatId, () => group.value);

// Asking a worker a question remains available in the owner room.
// The room the signed-in person's job questions are answered in: the owner's chat, or their own private room.
const questionsHere = computed<boolean>(() => owner.value.questionRoom === chatId);
// Whether the room's typing picture stands, its fade out included, as the picture tells it.
const typingStanding = ref(false);
// The height of the band the room's typing picture floats in: the picture's room while it stands and none otherwise,
// so the conversation's end stands as far above the input bar as the picture needs (docs/web.md, 「Presence and
// typing」).
const typingBand = computed<number>(() => (typingStanding.value ? TYPING_BAND_PX : 0));
// The reader's own writing in the box, told to the room's other readers (docs/web.md, 「Presence and typing」).
const typingTeller = useTypingTeller(chatId, writable);

// The part of the screen the conversation is read in: under the top bar and over the input bar, across the room.
function questionArea(): WindowFrame | null {
  const head = roomNavbar.value?.getBoundingClientRect();
  const foot = composerFoot.value?.getBoundingClientRect();

  if (head === undefined || foot === undefined) return null;

  return { left: foot.left, top: head.bottom, width: foot.width, height: Math.max(0, foot.top - head.bottom) };
}


// The room's menu gives the keyboard back to its button as it closes, a moment after it has gone; an entry that opened a
// sheet or a dialog keeps it instead, so the hand-back never takes it from a field typed in there (docs/web.md, the
// room screen's title bar).
const roomMenuContent = { align: "start" as const, onCloseAutoFocus: keepDialogFocus };

// Whether this room's menu carries the entry for the reader's own BMO beside it, and whose conversation it opens
// (docs/web.md, the room screen's overlay): the console's server answers it, holding the entry away from
// a chat service's room and from every private room. Read as the room opens, like the room's file limit; until the
// answer comes the entry stands nowhere, and a room whose standing cannot be told holds none.
const { data: roomOverlay } = useFetch<RoomOverlay>(() => `/api/rooms/${chatId}/overlay`, {
  key: `room-overlay-${chatId}`,
  lazy: true,
  server: false,
  default: () => ({ stands: false, supervisor: null, label: null, room: null })
});
const overlayStands = computed<boolean>(() => roomOverlay.value.stands);

const narrow = useNarrow();
const short = useTitleBarShort();
// What is under way for this room: whether its list stands open, and how many, for the menu's entry on a narrow screen.
const backgroundOpen = ref(false);
const backgroundCount = ref(0);
const menuItems = computed<DropdownMenuItem[][]>(() => [
  [
    // On a short bar the pinned button stands here, first, and on a narrow screen what waits after it, so the bar
    // keeps room for the room's name (docs/web.md, 「What was done to a message」 and the room screen's list of what is
    // under way).
    ...(short.value && pinnedShown.value !== null ? [{ label: t("room.label.pinned_count", { n: countText(pins.value.length) }), icon: "i-material-symbols-keep", onSelect: stepPinned }] : []),
    ...(narrow.value && (administrator.value || governs.value) && backgroundCount.value > 0
      ? [{ label: t("room.label.background_count", { n: countText(backgroundCount.value) }), icon: "i-material-symbols-pending-actions", onSelect: () => { backgroundOpen.value = true; } }]
      : []),
    { label: t("room.action.find"), icon: "i-material-symbols-search", onSelect: openFind },
    // The reader's own BMO beside the room, a private conversation over it, where the console's server says this room
    // carries it (docs/web.md, the room screen's overlay).
    ...(overlayStands.value ? [{ label: t("room.action.overlay"), icon: "i-material-symbols-chat-bubble-outline", onSelect: () => { overlayOpen.value = true; } }] : []),
    // Adding to the room's people, for a reader the dialog would hold something for: people where the room's check
    // lets them in, supervisors where the administrator may change the room, which stands also where a messenger
    // carries it (docs/web.md, the room screen's section on opening a room and letting people in).
    ...(writable.value && (entry.value.letIn || (entry.value.messenger && manages.value)) ? [{ label: t("members.action.let_in"), icon: "i-material-symbols-person-add-outline", onSelect: openLetIn }] : []),
    { label: t("room.action.choose_messages"), icon: "i-material-symbols-checklist", onSelect: startSelecting },
    { label: t("room.action.copy_all"), icon: "i-material-symbols-content-copy-outline", onSelect: () => void copyAll() },
    // The pinned order is one list for every reader, so only the administrator sets it (docs/web.md, the room
    // screen's pin).
    ...(manages.value ? [pinned.value
      ? { label: t("room.action.unpin"), icon: "i-material-symbols-keep-off-outline", onSelect: () => void pin(false) }
      : { label: t("room.action.pin"), icon: "i-material-symbols-keep-outline", onSelect: () => void pin(true) }] : []),
  ],
  // The session of a supervisor answering the room, handed over or reset, in its default one-to-one room alone, and in
  // any other room the clearing of its record, in a group of its own (docs/web.md, 「A supervisor's session handed over
  // or reset」, 「Clearing a room's record」).
  ...(sessionItems.value.length > 0 ? [sessionItems.value] : []),
  // Removing the room's registration stands last, in a group of its own (docs/web.md, the room
  // screen's registration removal).
  ...(removable.value ? [[{ label: t("room.action.remove_registration"), icon: "i-material-symbols-delete-outline", color: "error" as const, onSelect: () => { removalOpen.value = true; } }]] : [])
]);
// The supervisors answering the room whose session the reader may hand over or reset, read as the screen opens.
const { data: sessionActs } = useFetch<RoomSessionActs>(`/api/rooms/${chatId}/session-agents`, { key: `session-agents:${chatId}`, lazy: true, server: false, default: () => ({ ownRoom: false, agents: [], live: false }) });
const sessionAsk = ref<AgentSessionAsk | null>(null);
const sessionOpen = ref(false);
const clearRecord = useRoomClear();
const sessionItems = computed(() =>
  roomSessionItems(
    t,
    sessionActs.value ?? { ownRoom: false, agents: [], live: false },
    chatId,
    governs.value,
    (ask) => {
      sessionAsk.value = ask;
      sessionOpen.value = true;
    },
    () => void clearRecord(chatId, title.value)
  )
);
// Whether the room stands in the pinned order, as the room list read it.
const pinned = computed(() => listedRooms.value.some((room) => room.chatId === chatId && room.pinned));

// The room pinned or let go; the receiver writes the order, and every room list reads it again from there.
async function pin(on: boolean): Promise<void> {
  try {
    await $fetch(`/api/rooms/${chatId}/pin`, { method: "POST", body: { pinned: on } });
    await refreshNuxtData("rooms");
  } catch (error) {
    island.fail(error, t(on ? "room.error.pin_failed" : "room.error.unpin_failed"));
  }
}

// The room information the room's name opens, and the tab it last showed while this screen stands (docs/web.md, the
// room screen's room information).
const infoOpen = ref(false);
const infoTab = ref<RoomInfoTab>("members");

function openInfo(tab: RoomInfoTab): void {
  infoTab.value = tab;
  infoOpen.value = true;
}

// A room list's menu opens the room information on this screen by `?info` (docs/web.md, 「A room's menu in a room
// list」): the sheet opens on its members tab, and the address drops the word so a reload opens the room alone.
watch(
  () => (Number(route.params.chatId) === chatId ? route.query.info : undefined),
  (asked) => {
    if (asked === undefined) return;

    openInfo("members");
    void router.replace({ query: { ...route.query, info: undefined } });
  },
  { immediate: true }
);

// What the reader may do to the room's members, read as the screen opens; the members tab reads it again with them.
const { data: entry } = useFetch<RoomEntry>(`/api/rooms/${chatId}/entry`, { key: `room-entry:${chatId}`, lazy: true, server: false, default: () => ({ letIn: false, takeOut: false, messenger: false, leaves: false }) });
// The dialog that lets people in, standing over the room information's members tab.
const letInOpen = ref(false);

function openLetIn(): void {
  openInfo("members");
  letInOpen.value = true;
}

// A room the reader has left is no longer theirs to read: the list drops it and the screen goes home.
async function roomLeft(): Promise<void> {
  await refreshNuxtData("rooms");
  await navigateTo("/");
}
const overlayOpen = ref(false);
const removalOpen = ref(false);
// The room's registration was removed while this screen's own removal dialog stood open.
const removed = ref(false);

// A room whose registration was removed — from this dialog or from another device — is gone, so its
// screen goes home and says why; where this screen's removal dialog is open, once that is closed,
// so what the removal took stays to be read.
function leaveRemoved(): void {
  island.say({ title: t("room.message.room_removed"), tone: "warning" });
  void router.replace("/");
}

// A room its chat service gave another number is the same room there (docs/web.md, 「A room given another number」), so
// this screen goes to it in place, whether the stream says so or a read or a send of the old number is refused, and
// takes with it what this browser keeps for the room and what the box holds. Asked while it is on its way, it answers
// as that does: whether the screen goes.
let following: Promise<boolean> | null = null;
let screenGone = false;

onScopeDispose(() => {
  screenGone = true;
});

function followMove(): Promise<boolean> {
  following ??= goWhereMoved()
    .catch(() => false)
    .then((goes) => {
      if (!goes) {
        following = null;

        // What could not be moved stands as it was, and the lines on their way go on, what they came to meanwhile kept.
        if (leaving.value) {
          leaving.value = false;

          if (writable.value) void keptOutbox.save(chatId, outbox.value);

          void pump();
        }
      }

      return goes;
    });

  return following;
}

async function goWhereMoved(): Promise<boolean> {
  const away = (): boolean => screenGone || Number(route.params.chatId) !== chatId;
  const moved = await roomMovedTo(chatId, messageOfQuery(route.query.at));

  if (moved === null || away()) return false;

  const numberThere = async (messageId: ExactMessageId): Promise<ExactMessageId> => {
    const there = await roomMovedTo(chatId, messageId);

    if (there === null || there.messageId === null || there.chatId !== moved.chatId) throw new Error("the room moved again");

    return there.messageId;
  };
  const answering = replyTarget.value;
  const reply = answering === null ? null : { ...answering, messageId: await numberThere(answering.messageId) };

  leaving.value = true;

  if (writable.value) await keptOutbox.save(chatId, outbox.value);

  await keptOutbox.move(chatId, moved.chatId, numberThere);
  moveRoomDraft(chatId, moved.chatId);

  if (away()) return true;

  carryBox(moved.chatId, { tray: composer.value?.handOver() ?? null, reply });
  void refreshNuxtData("rooms");
  await router.replace({ path: roomRoute(moved.chatId), query: { ...route.query, at: moved.messageId ?? undefined }, hash: route.hash });

  return true;
}

// What the screen of the room's old number held in its box stands in this one's.
watch(
  composer,
  (box) => {
    const left = box === null ? null : carriedBox(chatId);

    if (box === null || left === null) return;
    if (left.tray !== null) box.takeOver(left.tray);

    replyTarget.value ??= left.reply;
  },
  { immediate: true, flush: "post" }
);

useBotEvents((event) => {
  if (movedRoom(event) === chatId) void followMove();
  if (removedRoom(event) !== chatId) return;

  if (removalOpen.value) {
    removed.value = true;
  } else {
    leaveRemoved();
  }
});

watch(removalOpen, (open) => {
  if (!open && removed.value) leaveRemoved();
});

// Who the input box offers an @ (docs/web.md, the room screen's section on mentions): everyone the room lists, beside
// anyone who spoke in it that the list leaves out, the reader's own senders left out, and the agents answering it — every supervisor the
// room names, the default answerer where it names none — each by its label. A name written into the words is what the receiver reads: a registered label or wake word.
const { agents: catalogue } = useAgentCatalogue();
// The room's agents for the mention list, by the names the receiver gives its answerers (docs/web.md, the room screen's
// mention section): each is called by the agent's own label and wears the picture the catalogue gives it, never by a
// room's own title — a chat session registered for one room is labeled by that room, and the agent is not.
// The largest file the room takes, by the chat service declaring it (docs/web.md, the room screen's input box): the
// console holds no limit of its own, so a file past the room's is turned away in the box, and any file goes where the
// room's chat services declare none or the read has not come back, the receiver then holding a file to it itself.
const { data: roomFileLimit } = useFetch<RoomFileLimit>(() => `/api/rooms/${chatId}/file-limit`, {
  key: `room-file-limit-${chatId}`,
  lazy: true,
  server: false,
  default: () => ({ limit: null })
});
const attachLimits = computed<AttachLimits>(() => ({ largest: roomFileLimit.value.limit, most: null }));
const { data: roomAnswerers } = useFetch<RoomAnswerers>(() => `/api/rooms/${chatId}/answerers`, {
  key: `room-answerers-${chatId}`,
  lazy: true,
  server: false,
  default: () => ({ default: "", voice: null, agents: [] })
});
const { data: roomMentionable } = useFetch<RoomMentionable>(() => `/api/rooms/${chatId}/mentionable`, {
  key: `room-mentionable-${chatId}`,
  lazy: true,
  server: false,
  default: () => ({ people: [] })
});
const mentionPeople = computed<MentionPerson[]>(() => {
  const listed = roomMentionable.value.people.filter((one) => one.person === null || !owner.value.senders.includes(one.person));
  const named = new Set(listed.map((one) => one.name));
  const said = roomFeed.messages.value
    .filter((message) => message.agent !== true && message.notice !== true && (message.senderId === null || !owner.value.senders.includes(message.senderId)));
  const spoke = new Map<string, (typeof said)[number]>();

  for (const message of said) {
    if (!spoke.has(message.senderName)) spoke.set(message.senderName, message);
  }

  return [
    ...listed.map((one) => ({
      name: one.name,
      person: one.person,
      avatar: avatarFor(avatars.value, "person", one.face, one.name, one.account === null ? one.face : Number(one.account))
    })),
    ...[...spoke.values()].filter((message) => !named.has(message.senderName)).map((message) => ({
      name: message.senderName,
      person: null,
      avatar: avatarFor(avatars.value, "person", message.senderId, message.senderName, identitySeed(senderIdentity(message)))
    }))
  ];
});
const mentionAgents = computed<MentionAgent[]>(() => {
  const named = roomAnswerers.value;
  const names = [...new Set([named.default, ...named.agents.map((answerer) => answerer.name)])].filter((name) => name !== "");

  return names.map((name) => ({
    name,
    label: agentNameLabel(t, { name, label: catalogue.value.agents.find((agent) => agent.name === name)?.label }),
    avatar: agentAvatar(avatars.value, name)
  }));
});
const mentionSources = computed(() => ({ people: mentionPeople.value, agents: mentionAgents.value }));

// Whom the console speaks as here: the signed-in person, so a message on its way reads as the one that replaces it —
// named and drawn as their own last line here, else by the name their account is shown by.
const speaker = computed<Speaker>(() => ownSpeaker(roomFeed.messages.value, owner.value.senderId, owner.value.name ?? t("room.label.me")));

// The mode the screen goes into to pick messages is a layer of the back gesture like anything
// floating over the room, which registers on its own: one press apiece, and only when none of
// them stands does a press leave the room.
useBackClose(selecting, () => stopSelecting());

// What the row waiting on the chat agent wears: the picture the chat agent's own answer will wear in this room.
const liveAgentName = computed(() => botSpeaker(roomFeed.messages.value).name);
const botFace = computed(() => botAvatar(roomFeed.messages.value, avatars.value));

// The agents the room's answerer typing marks say are writing, as the typing picture draws them among the people writing.
const typingHeld = useTyping();
const agentTypists = computed(() => answererTypists(typingAnswerers(typingHeld.value.get(chatId)), roomFeed.messages.value, avatars.value, t));

// The name and face a round's block wears: the default answerer's are the ones its answer will wear
// in this room; any other supervisor's are its own, the label the agents table gives it and the face its
// answers wear, whatever number its words stand under here.
function runShown(run: RunState): { speaker: Speaker; avatar: AvatarProps } {
  const other = otherAnswererOf(run.speaker);

  return other === undefined
    ? { speaker: botSpeaker(roomFeed.messages.value), avatar: botFace.value }
    : { speaker: { id: other.id, name: agentLabel(t, other.name) }, avatar: agentAvatar(avatars.value, other.name) };
}

// The key each message the owner sent stands under for its whole life: the key of the line that stood for it while
// it went, taken the moment the message takes that line's place and kept after the line is let go, so the message is
// the one row it already was and is never drawn again (docs/web.md, the room screen's section on a message being
// sent). It is read before the feed is drawn, so no frame stands the message under a key of its own.
const lives = shallowRef<ReadonlyMap<ExactMessageId, string>>(new Map());

watch(
  () => [outbox.value, roomFeed.messages.value, speaker.value.id] as const,
  ([items, messages, speakerId]) => {
    const found = [...standingKeys(items, messages, speakerId)].filter(([messageId]) => !lives.value.has(messageId));

    if (found.length > 0) lives.value = new Map([...lives.value, ...found]);
  },
  { immediate: true }
);
// The archived messages the feed stands: all of them but the ones a line on its way still stands for, a photo's
// message whose picture the archive has not kept yet among them (docs/web.md, the room screen's section on a
// message being sent).
const shownMessages = computed<ArchivedMessage[]>(() => {
  const held = heldMessages(outbox.value, roomFeed.messages.value, speaker.value.id);

  return held.size === 0 ? roomFeed.messages.value : roomFeed.messages.value.filter((message) => !held.has(message.messageId));
});
// The archive's rows, kept apart from the messages on their way, so sending one, its being sent and
// its being checked hand every row already standing the same row and draw none of them again; a read
// of the archive hands back the same row for every message it left as it was (docs/web.md, 「What
// arrives comes in at the end」).
const archived = computed<FeedItem[]>((standing) =>
  keptRows(
    standing,
    withLives(archivedRows(
      shownMessages.value,
      judgementIndex.value,
      imageUrl,
      avatars.value,
      // Which senders the feed reads as the signed-in person's own, and so which rows stand on the right
      // (docs/web.md, 「Which messages stand on the right」). It is this app's own answer rather than the bot's,
      // because the side a message stands on is decided as the row is drawn and a screen that waited on the bot would
      // lay the whole room out on one side and turn it over seconds later, or never while the bot is down.
      owner.value.senders
    ), lives.value)
  )
);
// The messages on their way, as the rows they stand as: the pictures of one press are one row. A line whose message the
// archive already carries stands no longer, even while its send is still out, so the archived message takes its place
// rather than standing beside it (docs/web.md, the room screen's section on a message being sent).
const pendingRows = computed<FeedItem[]>(() => {
  const echoed = echoedKeys(outbox.value, roomFeed.messages.value, speaker.value.id);

  return pendingItems(outbox.value.filter((held) => !echoed.has(held.key)), speaker.value, avatars.value);
});
// A line on its way stands at the foot, in the last day where its own is earlier (docs/web.md, 「The line's
// day」).
const days = computed<DayGroup[]>(() => atFoot(t, groupDays(t, archived.value), pendingRows.value));

// Where the room's line begins, asked once the reader has reached its oldest message: the chat services the room's
// past comes over from, each a service of the room that reads a room's past back; none elsewhere. Where that could not be learned the
// line says nothing, rather than calling the oldest message the conversation's start on a guess.
const lineBegins = computed<boolean>(() => !roomFeed.older.value && days.value.length > 0);
const past = ref<RoomPast | null>(null);
const lineBeginsText = computed<string>(() => {
  const readers = past.value?.readers ?? null;

  if (readers === null) return "";

  return readers.length > 0 ? t("room.status.held_from", { services: readers.join(", ") }) : t("room.status.start_of_talk");
});

watch(
  lineBegins,
  async (reached) => {
    if (!reached || past.value !== null) return;

    past.value = await $fetch<RoomPast>(`/api/rooms/${chatId}/past`).catch(() => ({ readers: null }));
  },
  { immediate: true }
);

// The days as the feed stands them, each as its senders' runs (docs/web.md, 「One sender's run is one
// block」).
const dayRuns = computed<{ key: string; day: DayGroup; runs: SenderRun[] }[]>(() =>
  days.value.map((day) => ({ key: day.key, day, runs: senderRuns(day.items, `day:${day.key}`) }))
);

// What each round at work says of itself while it works, one block to a round, standing at the conversation's
// foot under the day's rows beside its speaker's photo (docs/web.md, 「What it is doing right now」). A round with
// nothing to say stands no block, and the rounds standing their block through their ending are no longer at
// work and say nothing. While the stream cannot say its record is the bot's current word — before the bot's
// picture has come on it, and across a break — none stands either: what the record holds may be what was said
// before the break, and a line shows only while it is known to be what the round is saying now.
const reasoningRuns = computed<{ key: string; speaker: Speaker; avatar: AvatarProps; line: string }[]>(() =>
  current.value
    ? running.value.flatMap((run) => {
        const line = roundSaid(run.progress);

        return line === null ? [] : [{ key: runFeedKey(run), ...runShown(run), line }];
      })
    : []
);

// Whether each round's block stands open, kept by the block's key rather than in the block: a reader who folds
// one finds it folded when the round's next line comes and when the block stands again after its round fell
// quiet, and a block a reader folded never opens itself on them again.
const reasoningFolds = ref(new Map<string, boolean>());

function reasoningOpenOf(key: string): boolean {
  return reasoningFolds.value.get(key) ?? true;
}

function foldReasoning(key: string, open: boolean): void {
  reasoningFolds.value.set(key, open);
}

// Which of the live talks' records stand open, kept by the keys of their lines, so a record stays as the reader left
// it while older lines join it above and newer ones below. Every record starts folded.
const openLiveRows = ref(new Set<string>());
// The record a way to one of its lines opened, which stands open at once so the line has its place to be scrolled to.
const instantRecord = ref<string | null>(null);

const liveRecords = computed<Map<string, SenderRun>>(
  () => new Map(dayRuns.value.flatMap((entry) => entry.runs).flatMap((run) => (run.live ? run.rows.map((row) => [row.key, run] as const) : [])))
);

function liveRecordOpen(run: SenderRun): boolean {
  return run.rows.some((row) => openLiveRows.value.has(row.key));
}

function setLiveRecord(run: SenderRun, open: boolean): void {
  for (const row of run.rows) {
    if (open) {
      openLiveRows.value.add(row.key);
    } else {
      openLiveRows.value.delete(row.key);
    }
  }
}

function foldLiveRecord(run: SenderRun, open: boolean): void {
  instantRecord.value = null;
  setLiveRecord(run, open);
}

function foldedAway(key: string): boolean {
  const run = liveRecords.value.get(key);

  return run !== undefined && !liveRecordOpen(run);
}

function recordHead(run: SenderRun): HTMLElement | null {
  return scroller()?.querySelector<HTMLElement>(`[data-row="${CSS.escape(`live:${run.key}`)}"]`) ?? null;
}

// Every way to a line by its key opens the record that holds it first, and waits for the line to stand.
async function revealRow(key: string): Promise<void> {
  const run = liveRecords.value.get(key);

  if (run === undefined || liveRecordOpen(run)) return;

  instantRecord.value = run.key;
  setLiveRecord(run, true);
  await nextTick();
  await nextTick();
}

// The head's press: pauses or goes on with the record the replay stands in, and starts any other from its first line.
function toggleReplay(run: SenderRun): void {
  if (!run.rows.some((row) => row.key === replayAt.value)) {
    replayFrom(run, 0);
  } else if (replaying.value) {
    pauseReplay();
  } else {
    resumeReplay();
  }
}

function replayFrom(run: SenderRun, at: number): void {
  void revealRow(run.rows[at]!.key);
  playReplay(run.rows, at);
}

// The line the replay stands at is followed where its record is open.
watch(replayAt, async (key) => {
  if (key === null || foldedAway(key)) return;

  await nextTick();
  await nextTick();

  const row = scroller()?.querySelector(`[data-row="${CSS.escape(key)}"]`);

  if (row) {
    scrollWithin(row, "center");
    bottom?.release();
  }
});

// Which rows arrive, read off the rows standing before and after each change (docs/web.md, 「What
// arrives comes in at the end」). Only rows standing after the last row already there are new at the
// end; rows read in by paging, by opening the room or by going to a message, and the rows of a
// stretch read back down to the end, come in still. A row taking the place of the owner's message
// on its way is that message, and comes in still; one of theirs flying out of the input box flies.
watch(
  () => ({
    keys: dayRuns.value.flatMap((entry) => entry.runs.flatMap((run) => run.rows.map((row) => row.key))),
    pending: pendingRows.value.map((row) => row.key),
    back: roomFeed.newer.value
  }),
  (now, last) => {
    const before = last ?? { keys: [], pending: [], back: false };

    // A room with nothing in it yet takes its first rows as arrivals; any other takes only what
    // stands after the last row it already had.
    const known = new Set(before.keys);
    const after = now.keys.findLastIndex((key) => known.has(key));
    const fresh = before.keys.length === 0 ? now.keys : after === -1 ? [] : now.keys.slice(after + 1).filter((key) => !known.has(key));

    tailsStill.value = !opened.value || before.back || now.back || fresh.length > ARRIVALS_AT_ONCE;

    if (!opened.value || before.back || now.back) {
      return;
    }

    const pending = new Set(now.pending);
    const handedOver = before.pending.some((key) => !now.keys.includes(key));
    const rows = new Map(dayRuns.value.flatMap((entry) => entry.runs.flatMap((run) => run.rows)).map((row) => [row.key, row]));
    const rising = fresh.filter((key) => !pending.has(key) && !(handedOver && rows.get(key)?.look.side === "right"));

    // More rows at once than a round says is the room being read back — a page landing after a read
    // that failed, a stream that came back — and nothing of it rises.
    if (rising.length === 0 || fresh.length > ARRIVALS_AT_ONCE) {
      return;
    }

    arrivals.value = new Set([...arrivals.value, ...rising]);
    openArrivedRequest(rising.map((key) => rows.get(key)).filter((row) => row !== undefined));

    // A message arriving while the reader stands away is counted on the way down.
    if (awayFromEnd.value) {
      unseen.value += rising.filter((key) => rows.has(key)).length;
    }

    // A row rises once, as it first stands.
    setTimeout(() => {
      arrivals.value = new Set([...arrivals.value].filter((key) => !rising.includes(key)));
    }, 1000);
  }
);

// A request for a secret arriving at the end of the room open in front opens the form for its first request, once
// for each message in this tab; one read in by paging or opening the room opens nothing (docs/web.md, the secret
// store section).
const secretForm = useSecretForm();
const secretSaved = useSecretSaved();
const consoleBases = useConsoleBases();
const requestSecret = useSecretRequest();

function openArrivedRequest(arrived: readonly FeedItem[]): void {
  if (!manages.value || document.visibilityState !== "visible" || secretForm.value.open || document.querySelector("[role=dialog]:not([data-state=closed])") !== null) {
    return;
  }

  for (const row of arrived) {
    const request = row.pending === null ? secretRequestsOf(row.text, row.formats, consoleBases.value)[0] : undefined;

    if (request !== undefined && firstOpening(`${chatId}:${row.messageId}`)) {
      requestSecret(request, chatId, row.sentAt);

      return;
    }
  }
}

// A save from a request answered over this room puts the pack's line in it, the way words typed here go.
watch(secretSaved, (saved) => {
  if (saved === null || saved.target.kind !== "request" || saved.target.room !== String(chatId)) return;

  void send({ text: handedLines(t, [saved.handed], true), files: [] }, false);
});

// Every row the feed is showing, in the order they stand.
const rowKeys = computed<string[]>(() => days.value.flatMap((day) => day.items).map((item) => item.key));

const rovingKey = computed<string | null>(() => {
  const held = focusedKey.value;

  if (held !== null && rowKeys.value.includes(held) && !foldedAway(held)) return held;

  return rowKeys.value.findLast((key) => !foldedAway(key)) ?? null;
});

async function moveFocus(key: string, delta: number): Promise<void> {
  const next = rowKeys.value[rowKeys.value.indexOf(key) + delta];

  if (next === undefined) {
    return;
  }

  await revealRow(next);
  focusedKey.value = next;
  await nextTick();
  document.querySelector<HTMLElement>(`[data-message="${next}"]`)?.focus();
}

// Choosing and copying are about what the room holds, so a message still on its way is not in
// this list.
const items = computed<FeedItem[]>(() =>
  days.value.flatMap((day) => day.items).filter((item) => item.pending === null)
);
const itemKeys = computed<string[]>(() => items.value.map((item) => item.key));

// How far the reader has read, told to the server as messages come into sight, which moves the
// room's unread count in the sidebar (docs/web.md, 「Sidebar」). Nothing is marked until the room has
// taken its opening place, so the end it passes on the way to the first unread message is not read.
const opened = ref(false);
// The opening view is never animated: the end is pinned at once until the reader first touches the
// page, and only then do arriving rows glide as they otherwise would.
let opening = true;

useReadMarks({
  chatId,
  viewport: scroller,
  messages: roomFeed.messages,
  rows: () => new Set(items.value.flatMap((item) => (item.messageId === null ? [] : [item.messageId]))),
  newer: roomFeed.newer,
  away: awayFromEnd,
  settled: opened
});

// The first message the reader has not read, as the room list last said; null where it says none.
function firstUnread(): ExactMessageId | null {
  return rooms.value.find((room) => room.chatId === chatId)?.firstUnread ?? null;
}

// The room list carries the reader's own read mark, and the room opens at the first message it
// leaves unread; the list is waited for before that place is chosen, so a lazy read does not open the
// room at its end as though everything were read. A room its head says the list never holds has no mark
// there to wait for.
async function roomsSettled(): Promise<void> {
  const settled = (): boolean => roomsStatus.value !== "pending" || headRead.value?.listed === false;

  if (settled()) {
    return;
  }

  await new Promise<void>((settle) => {
    const stop = watch([roomsStatus, headRead], () => {
      if (settled()) {
        stop();
        settle();
      }
    });
  });
}

// The first unread message where it stands out of view with the feed at the room's end; null where
// the room opens at its end.
function firstUnreadOutOfView(): ExactMessageId | null {
  const first = firstUnread();
  const element = scroller();
  // A line in a folded record is as far in view as the record's head.
  const record = first === null ? undefined : liveRecords.value.get(`m${rowLine(first)}`);
  const row = first === null ? null : (rowOf(rowLine(first)) ?? (record === undefined ? null : recordHead(record)));

  if (first === null || element === null) {
    return null;
  }

  // A row the end's page does not hold is further back than the end's view reaches.
  return row === null || row.getBoundingClientRect().top < element.getBoundingClientRect().top ? first : null;
}

// The room opened at its end with its first unread message in the same page: that message is brought
// to the middle of the view where it stands out of view at the end, and the end is left.
async function standAtFirstUnread(): Promise<void> {
  const first = firstUnreadOutOfView();

  if (first !== null) await revealRow(`m${rowLine(first)}`);

  const row = first === null ? null : rowOf(rowLine(first));

  if (row !== null) {
    scrollWithin(row, "center");
    bottom?.release();
  }
}

// An archived message that arrives takes the place of the row that was standing for it. The
// feed is re-read on its own timer as well as after a send, so this is where a row goes.
watch(() => roomFeed.messages.value, settleOutbox);

function settleOutbox(): void {
  const handed = handOverPictures(landedPictures(outbox.value, roomFeed.messages.value, speaker.value.id));

  drop(settledKeys(outbox.value, roomFeed.messages.value, speaker.value.id, toUnixSeconds(Date.now())), handed);
}

// The pictures of the rows going because the archive carries them: each archived message keeps the
// shape its preview measured and draws that preview until its own copy has loaded, so the picture
// neither moves nor goes blank as it takes the row's place. The previews handed over are no longer
// the rows' to let go of.
const handedPictures = new Set<string>();

function handOverPictures(landed: readonly LandedPicture[]): Set<string> {
  for (const { messageId, place, previewUrl } of landed) {
    const key = messagePicture(messageId, place);
    const shape = shapeOf(previewUrl);

    if (shape !== null) {
      rememberShape(key, shape);
    }

    standIn(key, previewUrl);
    handedPictures.add(key);
  }

  return new Set(landed.map((one) => one.previewUrl));
}

onScopeDispose(() => {
  for (const key of handedPictures) {
    releaseStandIn(key);
  }
});

// A row whose message went and never came back leaves once its grace is out, whether or not the
// archive was read again by then.
let graceTimer: ReturnType<typeof setTimeout> | null = null;

watch(() => graceEndsAt(outbox.value), (ends) => {
  if (graceTimer !== null) {
    clearTimeout(graceTimer);
  }

  graceTimer = ends === null ? null : setTimeout(settleOutbox, Math.max(0, ends * 1000 - Date.now()) + 500);
});

onScopeDispose(() => {
  if (graceTimer !== null) {
    clearTimeout(graceTimer);
  }
});

// The panel scrolls its own body; the container this page fills it with sits inside it.
function scroller(): HTMLElement | null {
  return feedRef.value?.$el?.parentElement ?? null;
}

// The row an address names, brought into view. A row the feed holds is scrolled to; any other is
// read with the stretch of the room around it, which takes the feed away from the room's end until
// it is read back down to it — so a message from months ago costs three reads, not every page
// between it and today.
async function scrollToMessage(messageId: ExactMessageId): Promise<boolean> {
  await nextTick();
  await revealRow(`m${rowLine(messageId)}`);

  if (rowOf(rowLine(messageId)) === null) {
    if (!(await roomFeed.loadAround(messageId))) {
      return false;
    }

    bottom?.release();
    await nextTick();
    await revealRow(`m${rowLine(messageId)}`);
  }

  const row = rowOf(rowLine(messageId));

  if (row === null) {
    return false;
  }

  scrollWithin(row, "center");
  bottom?.release();

  return true;
}

// The room's opening at a message: the stretch around it read as the first read, and the rows
// scrolled in the same moment they are laid out, so the first frame drawn already stands there. The
// first unread message opens the room there only where it would stand out of view at the room's end
// (docs/web.md, 「Room screen」); a message the address names is always gone to.
async function openAt(messageId: ExactMessageId, asked: boolean): Promise<boolean> {
  if (!(await roomFeed.loadAround(messageId))) {
    return false;
  }

  await nextTick();

  if (!asked && !roomFeed.newer.value) {
    bottom?.jump();

    if (firstUnreadOutOfView() === null) {
      return true;
    }
  }

  await revealRow(`m${rowLine(messageId)}`);

  const row = rowOf(rowLine(messageId));

  if (row === null) {
    return false;
  }

  scrollWithin(row, "center");
  bottom?.release();

  return true;
}

// The row a message stands in, which is where a jump to it lands. A voice briefing of a line stands
// on that line rather than as a row — the island's own press is a jump to one — and a picture of an
// album stands in the album's row.
function rowLine(messageId: ExactMessageId): ExactMessageId {
  const briefs = roomFeed.messages.value.find((message) => message.messageId === messageId)?.briefs;

  if (briefs != null) {
    return briefs;
  }

  return items.value.find((item) => item.album?.some((picture) => picture.messageId === messageId))?.messageId ?? messageId;
}

function rowOf(messageId: ExactMessageId): HTMLElement | null {
  return scroller()?.querySelector<HTMLElement>(`[data-message="m${messageId}"]`) ?? null;
}

// A day chosen from a day heading's calendar: the first thing said that day or after it, and a day
// with nothing after it says so.
async function jumpToDay(day: string): Promise<void> {
  try {
    const found = await $fetch<RoomDayStart>(`/api/rooms/${chatId}/day`, { query: { date: day } });

    if (found.start === null) {
      island.say({ title: t("room.status.nothing_after") });

      return;
    }

    await jumpTo(found.start.messageId);
  } catch (error) {
    island.fail(error, t("room.error.jump_failed"));
  }
}

// A pressed quote: the message it answers, brought into view and marked for a moment.
async function jumpTo(messageId: ExactMessageId): Promise<void> {
  if (!(await scrollToMessage(messageId))) {
    island.say({ title: t("room.error.message_not_found"), tone: "warning" });

    return;
  }

  const key = `m${rowLine(messageId)}`;

  flashKey.value = key;
  setTimeout(() => {
    if (flashKey.value === key) {
      flashKey.value = null;
    }
  }, FLASH_MS);
}

// The menu's reply: the next send answers this message, and the keyboard goes to the box.
function startReply(key: string): void {
  const item = itemOf(key);

  if (item === undefined) {
    return;
  }

  replyTarget.value = replyOf(item);
  void nextTick(() => composer.value?.focus());
}

// The menu's quote: the message's words are opened to the browser's own selection, so the reader picks the part to
// quote on any screen; a finger's hold there selects rather than choosing. The hint names the next step, since a
// selection made on a phone shows nothing until it is read.
const QUOTE_HINT_KEY = "room-quote-choose-words";

function startQuote(key: string): void {
  if (selecting.value) stopSelecting();

  quotingKey.value = key;
  island.say({
    key: QUOTE_HINT_KEY,
    title: t("room.status.quote_choose_words"),
    duration: null,
    actions: [{ label: t("common.action.cancel"), press: stopQuote }]
  });
}

// The one way out of asking to quote: the row goes back to what it was and the hint comes down with it.
function stopQuote(): void {
  quotingKey.value = null;
  island.settle(QUOTE_HINT_KEY);
}

// A press outside the row asked to quote, the box and the hint, or Esc where no box stands, gives the asking up; a
// selection standing means words are being chosen, which the press may be adjusting.
function onQuotePress(event: MouseEvent): void {
  const target = event.target;

  if (
    target instanceof Element &&
    target.closest("[data-quoting], [data-quote-panel], [data-quote-note], [data-quote-menu], [role='status']") === null &&
    (getSelection()?.isCollapsed ?? true)
  ) {
    stopQuote();
  }
}

function onQuoteKey(event: KeyboardEvent): void {
  if (event.key === "Escape" && document.querySelector("[data-quote-panel]") === null && document.querySelector("[data-quote-menu]") === null) {
    stopQuote();
  }
}

watch(quotingKey, (key, before) => {
  if (key !== null && before === null) {
    document.addEventListener("click", onQuotePress, true);
    document.addEventListener("keydown", onQuoteKey);
  } else if (key === null) {
    document.removeEventListener("click", onQuotePress, true);
    document.removeEventListener("keydown", onQuoteKey);
  }
});

onScopeDispose(() => {
  if (import.meta.client) {
    document.removeEventListener("click", onQuotePress, true);
    document.removeEventListener("keydown", onQuoteKey);
  }
});

// A passage added to the box ends the asking: the part was chosen, the row goes back to what it was,
// and the keyboard goes to the composer.
watch(
  () => passageQuotes.value.length,
  (now, before) => {
    if (now <= before) return;

    stopQuote();
    void nextTick(() => composer.value?.focus());
  }
);

// The quote a send answering this message carries.
function replyOf(item: ArchivedItem): Quote {
  return {
    messageId: item.messageId,
    scope: "message",
    senderName: item.senderName,
    text: item.text,
    pictured: item.imageUrl !== null,
    ...(item.stickerPicture === true ? { sticker: true } : {}),
    attachment: item.attachments?.[0] ?? null
  };
}

// The message a send of passages answers: the reply the box holds, else the one message every passage came from where
// they all came from one.
function quotesReply(quotes: readonly PassageQuote[]): Quote | null {
  if (replyTarget.value !== null) return replyTarget.value;

  const sources = new Set(quotes.map((quote) => quote.messageId));
  const [only] = sources;
  const item = sources.size === 1 ? items.value.find((held): held is ArchivedItem => held.messageId === only) : undefined;

  return item === undefined ? null : replyOf(item);
}

// Sending words just chosen as a reply: one or several passages go at once as one message, a reply where they all
// came from one message, leaving the box and what it holds as they stand.
function sendQuote(quotes: PassageQuote[]): void {
  if (quotes.length === 0) return;

  stopQuote();
  void send({ text: quotedMessage("", quotes), files: [] }, false, quotesReply(quotes));
}

// A passage of the reader's own sent message given new words, or taken out where they are null: the message is
// edited to the words it would have been sent as, and one left with nothing is deleted as any message is.
async function rewriteQuote(rowKey: string, at: number, note: string | null): Promise<void> {
  const item = itemOf(rowKey);
  const quoted = item === undefined ? null : messageQuotes(item.text, quoteSource.value);

  if (item === undefined || quoted === null) return;

  const text = rewrittenQuote(quoted, at, note);

  if (text.trim() === "") {
    await removeMessage(rowKey);

    return;
  }

  if (note === null) {
    const taken = await askFirst({
      title: t("room.message.quote_delete_ask"),
      item: quoted.quotes[at]?.text ?? "",
      effect: t("room.message.quote_delete_note"),
      confirm: t("common.action.delete")
    });

    if (!taken) return;
  }

  try {
    await editRow(item, text);
  } catch (error) {
    island.fail(error, t("room.error.edit_failed"));
  }
}

function cancelReply(): void {
  replyTarget.value = null;
}

// Esc in the box drops the reply, when there is one to drop.
function onEscape(event: KeyboardEvent): void {
  if (replyTarget.value === null) {
    return;
  }

  event.preventDefault();
  cancelReply();
}

// The room's end. A feed standing back in the room reads its end first.
async function scrollToBottom(): Promise<void> {
  if (roomFeed.newer.value) {
    await roomFeed.load();
  }

  await nextTick();

  bottom?.jump();
}

// Render first, then follow only if the reader still stands at the end. The resize observer
// covers later image loads and streaming growth as well as changes to the viewport itself.
async function followAfterRender(): Promise<void> {
  await nextTick();
  bottom?.follow();
}

// Reading upward: the older page is prepended, so the row the reader sees is put back where it
// stood. That row is read as the page lands rather than when it was asked for, since a jump — a
// quote, a picture's show-in-message — may have taken the feed elsewhere in the meantime; and the
// row is put back by where it now stands rather than by what grew, since the browser has already
// held it in place itself wherever the feed was not at its very top. Reading downward in a feed
// standing back in the room: the newer page is appended under the reader, who stays where they are.
// How far the feed must move before its direction is read, and where it stood when it was last read.
const SCROLL_TURN_PX = 4;
let lastScrollTop = 0;

async function onScroll(): Promise<void> {
  const element = scroller();

  if (element === null) {
    return;
  }

  // The way the reader is going, read off a move of more than a few pixels so a pixel's settling
  // does not turn it about.
  const moved = element.scrollTop - lastScrollTop;

  if (Math.abs(moved) > SCROLL_TURN_PX) {
    scrolledUp.value = moved < 0;
    lastScrollTop = element.scrollTop;
  }

  if (roomFeed.newer.value && element.scrollHeight - element.scrollTop - element.clientHeight < SCROLL_BOTTOM_THRESHOLD_PX) {
    await roomFeed.loadNewer();

    return;
  }

  if (element.scrollTop > SCROLL_TOP_THRESHOLD_PX) {
    return;
  }

  const held: { place: { putBack: () => void } | null } = { place: null };
  // Runs before the page is drawn, while the rows standing are still the ones the reader sees.
  const stop = watch(
    () => roomFeed.messages.value,
    () => {
      held.place ??= feedPlace(element, firstMessageInView(element));
    },
    { flush: "pre" }
  );
  const added = await roomFeed.loadOlder();

  stop();

  if (added === 0) {
    return;
  }

  await nextTick();
  held.place?.putBack();
}

// The menu's select starts choosing, with the message it was opened on already picked.
function startAt(key: string): Promise<void> {
  stopQuote();

  return keepFeedStill(() => {
    selecting.value = true;
    selected.value = new Set([key]);
    anchor.value = key;
  }, key);
}

// Entering choosing and leaving it are meant to move no row: the bar grows over the feed rather than
// taking its room, and the messages only slide aside. The feed is held through the change all the
// same, so nothing the change draws can carry the reader off: the message named — the one a finger
// holds — or else the first one in view stays where it stood, and a reader at the room's end stays at
// the end.
async function keepFeedStill(change: () => void, key: string | null = null): Promise<void> {
  const element = scroller();

  if (element === null) {
    change();

    return;
  }

  const place = feedPlace(element, key);

  change();
  await nextTick();
  place.putBack();
}

// Where the reader stands in the feed, and what puts them back there once the rows around them
// have moved: at the room's end, or the message named — else the first one in view — at the height
// it stood. Putting back lands in the same place however often it runs.
function feedPlace(element: HTMLElement, key: string | null = null): { atEnd: boolean; putBack: () => void } {
  const atEnd = key === null && !roomFeed.newer.value && element.scrollHeight - element.scrollTop - element.clientHeight <= 1;
  const held = key ?? firstMessageInView(element);
  const rowTop = (): number | null => (held === null ? null : (element.querySelector(`[data-message="${held}"]`)?.getBoundingClientRect().top ?? null));
  const was = rowTop();

  return {
    atEnd,
    putBack() {
      if (atEnd) {
        bottom?.jump();

        return;
      }

      const now = rowTop();

      if (was !== null && now !== null) {
        element.scrollTop += now - was;
      }
    },
  };
}

// A video taken full screen takes the feed's end with it, and the bottom test reads a reader in the
// middle as standing at the end; one who was not there is let go of following once put back.
function fullscreenPlace(element: HTMLElement): () => void {
  const place = feedPlace(element);

  return () => {
    place.putBack();

    if (!place.atEnd) {
      bottom?.release();
    }
  };
}

function firstMessageInView(element: HTMLElement): string | null {
  const top = element.getBoundingClientRect().top;

  for (const row of element.querySelectorAll<HTMLElement>("[data-message]")) {
    if (row.getBoundingClientRect().bottom > top) {
      return row.getAttribute("data-message");
    }
  }

  return null;
}

// A line chosen inside a folded record, by a range or by choosing all, opens it.
watch(selected, (now, before) => {
  const hidden = [...now].filter((key) => !before.has(key) && foldedAway(key));

  if (hidden.length > 0) {
    void keepFeedStill(() => {
      for (const key of hidden) setLiveRecord(liveRecords.value.get(key)!, true);
    });
  }
});

function pick(key: string, range: boolean): void {
  const keys = items.value.map((item) => item.key);
  const from = anchor.value === null ? -1 : keys.indexOf(anchor.value);
  const to = keys.indexOf(key);

  if (range && from !== -1 && to !== -1) {
    const next = new Set(selected.value);

    for (const between of keys.slice(Math.min(from, to), Math.max(from, to) + 1)) {
      next.add(between);
    }

    selected.value = next;

    return;
  }

  const next = new Set(selected.value);

  if (!next.delete(key)) {
    next.add(key);
  }

  selected.value = next;
  anchor.value = key;
}

// A finger held on a message chooses it — the room goes into choosing if it was not — and a finger
// that goes on to move chooses every message it passes, scrolling the feed while it stands at an
// edge. The gesture itself is the console's own, shared with every other list that chooses more
// than one row; what this room says of it is which presses are its to read — a finger on a chosen
// message is left to the browser, whose hold there selects the words — and what a hold means here.
useDragSelect({
  surface: () => feedRef.value?.$el ?? null,
  scroller,
  rowMark: "data-message",
  choosableMark: "data-choosable",
  keys: () => items.value.map((item) => item.key),
  selected,
  // A hold on the words of the row the reader asked to quote is the browser's selection; elsewhere it chooses the row.
  press: (key) => (quotingKey.value === key || (selecting.value && selected.value.has(key)) ? "browser" : "hold"),
  // The held message stays under the finger while choosing opens around it.
  hold: (key) => {
    if (!selecting.value) {
      return startAt(key);
    }

    return keepFeedStill(() => {
      selected.value = new Set([...selected.value, key]);
      anchor.value = key;
    }, key);
  }
});

// Finding a phrase in the room (docs/web.md, the room screen's find): the numbers of the messages of the whole room
// that hold it, oldest first, as the receiver answers them, the one shown among them, and the marks on what stands on
// the screen. A hit not loaded is read with the stretch around it when it is stepped to. The bar grows by the find row
// as it does for choosing, and the two never stand at once.
const finding = ref(false);
const findQuery = ref("");
const found = ref<ExactMessageId[]>([]);
const findShown = ref<ExactMessageId | null>(null);
const findBox = useTemplateRef<{ inputRef?: HTMLInputElement }>("findBox");
const barGrown = computed(() => selecting.value || finding.value);
const foundAt = computed(() => {
  const at = findShown.value === null ? -1 : found.value.indexOf(findShown.value);

  return at === -1 ? null : at;
});
const findCount = computed(() =>
  findQuery.value.trim() === "" ? "" : t("room.status.find_count", { at: foundAt.value === null ? 0 : foundAt.value + 1, n: found.value.length })
);

useBackClose(finding, () => closeFind());

function openFind(): void {
  if (selecting.value) stopSelecting();

  finding.value = true;
  void nextTick(() => findBox.value?.inputRef?.focus());
}

function closeFind(): void {
  finding.value = false;
  findQuery.value = "";
  findShown.value = null;
  found.value = [];
  findAsked += 1;
  clearFound();
}

// The room's hits of the phrase now typed. An answer that arrives after a later question was put is dropped.
let findAsked = 0;

async function askHits(): Promise<void> {
  const asked = (findAsked += 1);
  const phrase = findQuery.value.trim();

  if (!finding.value || phrase === "") {
    found.value = [];

    return;
  }

  try {
    const answer = await $fetch<RoomHits>(`/api/rooms/${chatId}/hits`, { query: { q: phrase } });

    if (asked === findAsked) found.value = answer.messageIds;
  } catch (error) {
    if (asked !== findAsked) return;

    found.value = [];
    island.fail(error, t("room.error.find_failed"));
  }
}

// A step to the hit before or after the one shown, which is brought into view and marked for a moment. A step pressed
// while the phrase is still being typed asks for the room's hits first and shows the newest, as the typing would have.
async function stepFound(by: -1 | 1): Promise<void> {
  if (typed !== null) {
    clearTimeout(typed);
    typed = null;
    findShown.value = null;
    await askHits();
  }

  const at = steppedHit(found.value.length, foundAt.value, by);

  if (at === null) return;

  findShown.value = found.value[at]!;
  await jumpTo(findShown.value);
}

// A phrase typed asks for its hits and shows the newest, a moment after the typing stops.
let typed: ReturnType<typeof setTimeout> | null = null;

watch(findQuery, () => {
  if (typed !== null) clearTimeout(typed);

  typed = setTimeout(async () => {
    typed = null;
    findShown.value = null;
    await askHits();
    if (found.value.length > 0) void stepFound(-1);
  }, 300);
});

// A message that comes in at the room's end while the find is open is asked for again; the hit shown stays the one shown
// where the new list still holds it.
watch(
  () => (roomFeed.newer.value ? null : (roomFeed.messages.value[roomFeed.messages.value.length - 1]?.messageId ?? null)),
  (end, before) => {
    if (finding.value && typed === null && end !== null && before !== undefined && end !== before) void askHits();
  }
);

// The marks follow the phrase, the hit shown and every row that comes or goes.
watch(
  () => [finding.value, findQuery.value, findShown.value, items.value.length, openLiveRows.value.size] as const,
  async () => {
    await nextTick();
    await nextTick();

    if (!finding.value) {
      clearFound();

      return;
    }

    const shown = findShown.value === null ? null : `m${rowLine(findShown.value)}`;

    markFound(scroller(), findQuery.value, (row) => row.getAttribute("data-message") === shown);
  },
  { flush: "post" }
);

onBeforeUnmount(clearFound);

// The box they write in stands through the mode, so entering and leaving it touch neither the box
// nor where the keyboard is.
function startSelecting(): void {
  closeFind();
  stopQuote();
  void keepFeedStill(() => {
    selecting.value = true;
    selected.value = new Set();
    anchor.value = null;
  });
}

function stopSelecting(): void {
  void keepFeedStill(() => {
    selecting.value = false;
    selected.value = new Set();
    anchor.value = null;
  });
}

// One band to each run of messages chosen one after another, from the top of its first row to the
// foot of its last and across the whole of the scrolling panel but its scrollbar, measured off the
// rows and the panel as they stand inside the feed. It is measured again as
// the choice changes and as the feed changes size — a picture landing, the window narrowing.
interface ChoiceBox {
  key: string;
  top: number;
  left: number;
  width: number;
  height: number;
}

const choiceBoxes = ref<ChoiceBox[]>([]);

function measureChoice(): void {
  const content = feedRef.value?.$el;

  if (!selecting.value || content === undefined || selected.value.size === 0) {
    choiceBoxes.value = [];

    return;
  }

  const origin = content.getBoundingClientRect();
  const panel = scroller();
  const left = panel === null ? 0 : panel.getBoundingClientRect().left - origin.left;
  const width = panel?.clientWidth ?? origin.width;
  // A chosen line in a record folded since stands on the record's head.
  const rowOf = (key: string) => {
    const held = foldedAway(key) ? `live:${liveRecords.value.get(key)!.key}` : key;

    return content.querySelector(`[data-row="${CSS.escape(held)}"]`)?.getBoundingClientRect() ?? null;
  };

  choiceBoxes.value = chosenRuns(itemKeys.value, selected.value).flatMap((run) => {
    const first = rowOf(run[0]!);
    const last = rowOf(run[run.length - 1]!);

    return first === null || last === null
      ? []
      : [{ key: run[0]!, top: first.top - origin.top, left, width, height: last.bottom - first.top }];
  });
}

watch([selecting, selected, itemKeys], () => measureChoice(), { flush: "post" });

let choiceSizes: ResizeObserver | null = null;

watch(
  selecting,
  (on) => {
    choiceSizes?.disconnect();
    choiceSizes = null;

    const content = feedRef.value?.$el;

    if (on && content !== undefined) {
      choiceSizes = new ResizeObserver(() => measureChoice());
      choiceSizes.observe(content);
    }
  },
  { flush: "post" }
);

onBeforeUnmount(() => choiceSizes?.disconnect());

// The whole choice is taken or given up at once, which is what the toolbar's checkbox stands for.
function chooseAll(all: boolean): void {
  selected.value = all ? new Set(itemKeys.value) : new Set();
  anchor.value = null;
}

// What is copied is the whole record of those messages — every judgement, whatever the
// screen is showing — under the room it came from.
async function copyReport(chosen: FeedItem[]): Promise<void> {
  if (chosen.length === 0) {
    return;
  }

  // What a chip reads only when opened is read for the copy, every message at once.
  const items = await Promise.all(chosen.map(async (item) => ({ ...copyItemOf(item), chips: await copyChipsOf(chatId, item) })));
  const done = await copyText(reportOf(t, title.value, chatId, items));

  island.say(
    done
      ? { title: t("room.message.messages_copied", { n: countText(chosen.length) }), tone: "success" }
      : { title: t("common.error.copy_failed"), tone: "error" }
  );
}

async function copyOne(key: string): Promise<void> {
  const item = items.value.find((held) => held.key === key);

  if (item === undefined) {
    return;
  }

  await copyReport([item]);
}

// The menu's copy-conversation-number: which room and which message, for the chat agent to find it by.
async function copyRef(key: string): Promise<void> {
  const item = itemOf(key);

  if (item === undefined) {
    return;
  }

  const done = await copyText(messageRef(t, title.value, chatId, item.messageId));

  island.say(
    done
      ? { title: t("room.message.id_copied"), tone: "success" }
      : { title: t("common.error.copy_failed"), tone: "error" }
  );
}

// The menu's copy-text-only: the words alone, with none of the record around them.
async function copyBody(key: string): Promise<void> {
  const item = items.value.find((held) => held.key === key);

  if (item === undefined) {
    return;
  }

  const done = await copyText(bodyOf(item));

  island.say(
    done
      ? { title: t("room.message.text_copied"), tone: "success" }
      : { title: t("common.error.copy_failed"), tone: "error" }
  );
}

// Copying is what a selection is for, so a copy ends the selection.
async function copySelected(): Promise<void> {
  if (selected.value.size === 0) {
    return;
  }

  await copyReport(items.value.filter((item) => selected.value.has(item.key)));
  stopSelecting();
}

async function copyAll(): Promise<void> {
  await copyReport(items.value);
}

function onDrop(event: DragEvent): void {
  dragging.value = false;
  composer.value?.attach([...(event.dataTransfer?.files ?? [])]);
}

// The rows still standing hold the previews the tray handed them.
function release(): void {
  for (const url of previewsOf(outbox.value, outbox.value.map((held) => held.key))) {
    URL.revokeObjectURL(url);
  }
}

onScopeDispose(release);

// Pressing send puts the words and the files in the feed at once and hands them to the bot
// afterwards, so nothing waits on the round trip. The box and the tray are emptied here
// because what was in them is standing in the conversation now. Words the console puts in the room
// itself go the same road and leave the box, and the reply it holds, as they stand.
async function send(message: ComposedMessage, fromBox = true, answering: Quote | null = null): Promise<void> {
  typingTeller.stopped();

  if (message.files.some((file) => file.voice !== undefined) && message.files.length > 1) {
    island.say({ title: t("room.error.voice_with_files"), tone: "warning" });

    return;
  }

  // Passages quoted over the box go in the same message as the words, their reply the one message they came from.
  // The names picked in the box lose their @ here, where the words are final, and each person among them is told by
  // the span their name stands at; the passages quoted after the words move none.
  const named = fromBox ? mentionedWords(message.text, mentionCandidates(mentionSources.value)) : { text: message.text, mentions: [] };
  const quotes = fromBox ? passageQuotes.value : [];
  const text = quotes.length > 0 ? quotedMessage(named.text, quotes) : named.text;
  const reply = !fromBox ? answering : quotes.length > 0 ? quotesReply(quotes) : replyTarget.value;
  const fresh = outboxOf(text, message.files, toUnixSeconds(Date.now()), reply, named.mentions);

  if (fresh.length === 0) {
    return;
  }

  // A feed standing back in the room reads its end first; one already there takes what is sent as
  // the new part, read from its first line.
  const back = roomFeed.newer.value;

  // A picture keeps the room its shape asks for from its first drawing, so its bubble neither jumps
  // when it loads nor rises at one size and lands at another.
  await Promise.all(
    fresh.map(async (held) => {
      const preview = held.file?.previewUrl ?? null;
      const shape = preview === null ? null : await measurePicture(preview);

      if (preview !== null && shape !== null) {
        rememberShape(preview, shape);
      }
    })
  );

  // Where each message rises from, read while the input box still holds it.
  const starts = back || !fromBox ? [] : riseStarts(fresh);

  if (!back) {
    bottom?.catchUp();
  }

  outbox.value = [...outbox.value, ...fresh];

  if (fromBox) {
    composer.value?.clear({ keepPreviews: true });
    replyTarget.value = null;
    stopQuote();
    passageQuotes.value = [];
  }

  if (back) {
    await scrollToBottom();
  } else {
    void riseInto(fresh, starts);
  }

  await pump();
}

// Where each message just sent rises from (docs/web.md, 「What arrives comes in at the end」): the place
// its first part stood in the input box — the preview of its file, or the first line of its words. A
// reader who asked for less movement sees each arrive at once.
function riseStarts(fresh: readonly OutboxItem[]): (Point | null)[] {
  const form = composerFoot.value?.querySelector("form");

  if (form === null || form === undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return fresh.map(() => null);
  }

  const previews = [...form.querySelectorAll("[data-picked]")];
  const words = form.querySelector<HTMLElement>("[data-composer-words]");
  const wordsAt = words === null ? null : wordsOrigin(words);
  let picked = 0;

  return fresh.map((held) => {
    const preview = held.file === null ? null : previews[picked++];
    const at = held.file === null ? wordsAt : ((preview?.querySelector("img") ?? preview)?.getBoundingClientRect() ?? null);

    return at === null ? null : { x: at.left, y: at.top };
  });
}

// Where the first line of words stood in the editor they were typed in: inside its own padding.
function wordsOrigin(words: HTMLElement): { left: number; top: number } {
  const at = words.getBoundingClientRect();
  const style = getComputedStyle(words);

  return { left: at.left + Number.parseFloat(style.paddingLeft), top: at.top + Number.parseFloat(style.paddingTop) };
}

// Each message just sent rises into the bubble it now stands as, from the frame that bubble is put in
// the list: the flight is laid over it before that frame is painted, so the box emptying and the
// flight leaving it are one frame, with no frame of either the bubble standing in its place or of
// nothing at all.
async function riseInto(fresh: readonly OutboxItem[], starts: readonly (Point | null)[]): Promise<void> {
  const timing = flightTiming(document.documentElement);

  if (timing === null) {
    return;
  }

  await nextTick();

  await Promise.all(
    fresh.map((held, at) => {
      const start = starts[at] ?? null;
      const bubble = document.querySelector<HTMLElement>(`[data-row="${held.key}"] [data-bubble]`);

      if (start === null || bubble === null) {
        return undefined;
      }

      const landed = landedAs(held.key);

      return riseOutOf(bubble, start, timing, landed.bubble).finally(landed.stop);
    })
  );
}

// The bubble standing for a message on its way once the archived message has taken its row's place:
// the number the bot sent it as is noted while the row is still the outbox's, since the row goes
// with it, until `stop`.
function landedAs(key: string): { bubble: () => HTMLElement | null; stop: () => void } {
  let sentAs: ExactMessageId | null = null;

  const stop = watch(outbox, (items) => {
    sentAs = items.find((held) => held.key === key)?.messageId ?? sentAs;
  }, { flush: "sync" });

  return { bubble: () => (sentAs === null ? null : (rowOf(sentAs)?.querySelector<HTMLElement>("[data-bubble]") ?? null)), stop };
}


// The sends go one at a time, in the order they were pressed (docs/web.md, the room screen's section on sending one line at a time): the
// next goes once the one before it has answered. A send that met no bot or no app waits, and the
// ones behind it wait behind it; it goes again after a rest that grows with each try, or at once when
// the bot is read answering again or the browser comes back online.
let pumping = false;
let waitingTries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

async function pump(): Promise<void> {
  if (pumping || leaving.value) {
    return;
  }

  pumping = true;

  if (retryTimer !== null) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  try {
    for (let batch = nextSend(outbox.value); batch.length > 0; batch = nextSend(outbox.value)) {
      const outcome = await deliver(batch);

      // The room is under another number, and its screen there sends on what this one had not.
      if (leaving.value) {
        return;
      }

      if (outcome === "waiting") {
        waitingTries += 1;
        retryTimer = setTimeout(() => void pump(), sendRetryMs(waitingTries));

        return;
      }

      waitingTries = 0;
    }
  } finally {
    pumping = false;
  }
}

watch(reachable, (now) => {
  if (now) {
    void pump();
  }
});

function onOnline(): void {
  void pump();
}

onMounted(() => window.addEventListener("online", onOnline));

onScopeDispose(() => {
  if (import.meta.client) {
    window.removeEventListener("online", onOnline);
  }

  if (retryTimer !== null) {
    clearTimeout(retryTimer);
  }
});

// The lines this browser kept for the room stand again where they stood, and what had not been
// answered goes on, its wait started afresh. A line whose send ran late has its key asked after at
// once; one already in the archive leaves at once.
async function restoreOutbox(): Promise<void> {
  const kept = await keptOutbox.load(chatId);
  const standing = new Set(outbox.value.map((held) => held.key));
  const back = kept.filter((held) => !standing.has(held.key));

  if (back.length === 0) {
    return;
  }

  outbox.value = [...back, ...outbox.value];
  settleOutbox();
  void checkRound();
  void pump();
}

// Hands one send to the bot and writes on each row what came back: the words through the say
// route, the files through the attach route, which answers for each file on its own. Every try of
// one send carries its key, so the app hands it to the bot once however often it is tried.
async function deliver(batch: readonly OutboxItem[]): Promise<SendOutcome | "answered"> {
  const files = batch.filter((held) => held.file !== null);
  const first = batch[0];

  if (first === undefined) {
    return "answered";
  }

  try {
    const voice = first.file?.voice !== undefined;

    if (voice) {
      const body = attachmentBody(first.text, [first.file as PickedFile], first.reply?.messageId ?? null);

      body.set("key", first.sendKey);

      const answer = await $fetch<SentMessage>(`/api/rooms/${chatId}/voice`, { method: "POST", body });

      outbox.value = withSent(outbox.value, first.key, answer.messageId);
    } else if (files.length > 0) {
      const body = attachmentBody(first.text, files.map((held) => held.file as PickedFile), files[0]?.reply?.messageId ?? null);

      body.set("key", first.sendKey);

      const answer = await $fetch<SentAttachments>(`/api/rooms/${chatId}/attach`, { method: "POST", body });

      markFiles(files, answer);
    } else {
      const said = await $fetch<SentMessage>(`/api/rooms/${chatId}/say`, {
        method: "POST",
        body: { text: first.text, mentions: first.mentions, replyTo: first.reply?.messageId, key: first.sendKey }
      });

      outbox.value = withSent(outbox.value, first.key, said.messageId);
    }
  } catch (error) {
    // A room under another number took nothing under this one, so the send goes from its screen there, as it stands.
    if (leaving.value || (roomMissing(error) && (await followMove()))) {
      return "waiting";
    }

    const outcome = sendOutcome(error);

    // Nothing went: the send waits for a bot and an app to answer, and goes again as it stands, however long
    // that takes, the sends behind it waiting behind it; the owner deletes it where it is no longer wanted.
    if (outcome === "waiting") {
      outbox.value = withWaiting(outbox.value, batch.map((held) => held.key));

      if (administrator.value) void readControl();

      return outcome;
    }

    // What another try of its key is still carrying may well be in the room already.
    if (outcome === "checking") {
      check(batch);
      await settle();
      settleOutbox();

      return outcome;
    }

    const reason = failureText(error, t("common.error.not_sent"));

    for (const held of batch) {
      outbox.value = withFailed(outbox.value, held.key, reason);
    }

    if (administrator.value) await readControl();

    return outcome;
  }

  // The archive is read again at once; the row stands until the message it stands for is in
  // it, or until it is plain that no message is coming — a file that is no message of its own.
  await settle();
  settleOutbox();

  return "answered";
}

// The attach route answers file by file, by name; each row takes its own answer.
function markFiles(batch: readonly OutboxItem[], answer: SentAttachments): void {
  const left = [...batch];
  const take = (name: string): OutboxItem | undefined => {
    const at = left.findIndex((held) => held.file?.file.name === name);

    return at === -1 ? undefined : left.splice(at, 1)[0];
  };

  // The pictures of one message stand by their place in it, in the order they went.
  const placed = new Map<ExactMessageId, number>();

  for (const one of answer.sent) {
    const held = take(one.name);

    if (held !== undefined) {
      // The picture's shape follows it to the archived message that takes its row's place.
      const shape = shapeOf(held.file?.previewUrl);

      if (shape !== null && one.messageId !== null) {
        const place = placed.get(one.messageId) ?? 0;

        placed.set(one.messageId, place + 1);
        rememberShape(messagePicture(one.messageId, place), shape);
      }

      outbox.value = withSent(outbox.value, held.key, one.messageId);
    }
  }

  for (const failure of answer.failed) {
    const held = take(failure.name);

    if (held !== undefined) {
      outbox.value = withFailed(outbox.value, held.key, failure.reason);
    }
  }

  check(answer.checking.flatMap((one) => take(one.name) ?? []));

  // A file the answer does not name has no account of what became of it, and is not sent again
  // under a key that would only answer the same.
  for (const held of left) {
    outbox.value = withFailed(outbox.value, held.key, t("common.error.not_sent"));
  }
}

// Rows another try of their key is still carrying wait for the archive to carry them, and have their key
// asked after every few seconds for the message the send went out as, which a line the archive keeps as
// another speaker's is found by alone. A row waits so until one of the two settles it, or the owner deletes
// it (docs/web.md, the room screen's 「Checking」).
const CHECK_EVERY_MS = 5_000;
let checkTimer: ReturnType<typeof setTimeout> | null = null;
let checkingRound = false;
// Whether the screen has gone, so a round still answering leaves no timer behind it.
let checksOver = false;

function check(rows: readonly OutboxItem[]): void {
  if (rows.length === 0) {
    return;
  }

  for (const held of rows) {
    outbox.value = withChecking(outbox.value, held.key);
  }

  watchChecks();
}

function watchChecks(): void {
  if (checksOver || checkTimer !== null || !outbox.value.some((held) => held.state === "checking")) {
    return;
  }

  checkTimer = setTimeout(() => {
    checkTimer = null;
    void checkRound();
  }, CHECK_EVERY_MS);
}

async function checkRound(): Promise<void> {
  if (checkingRound) {
    return;
  }

  checkingRound = true;

  try {
    const answered = await askKeys();

    // A row the key answered for is the archived message by number, which the archive is read for.
    if (answered) {
      await settle();
    }

    settleOutbox();
  } finally {
    checkingRound = false;
    watchChecks();
  }
}

// Each checked row's key asked after, and what it came to written on the row; whether any came back
// as the message it went out as. A key that could not be asked is asked again next round.
async function askKeys(): Promise<boolean> {
  const outcomes = await Promise.all(
    keyChecks(outbox.value).map(async (held) => ({
      key: held.key,
      outcome: await $fetch<SendOutcomeRecord<SentMessage>>(`/api/rooms/${chatId}/sends/${held.sendKey}`).catch(() => null)
    }))
  );

  for (const { key, outcome } of outcomes) {
    if (outcome !== null) {
      outbox.value = withKeyOutcome(outbox.value, key, outcome);
    }
  }

  // A key no record stands under is a send that did not go, and it goes again.
  if (outcomes.some(({ outcome }) => outcome?.state === "unknown")) {
    void pump();
  }

  return outcomes.some(({ outcome }) => outcome?.state === "answered");
}

onScopeDispose(() => {
  checksOver = true;

  if (checkTimer !== null) {
    clearTimeout(checkTimer);
  }
});

// A row that failed goes again as it stands, words, file and all.
function retry(key: string): void {
  const held = outbox.value.find((one) => one.key === key);

  if (held === undefined || held.state !== "failed") {
    return;
  }

  outbox.value = withResending(outbox.value, key);

  void pump();
}

// A row the owner gives up on leaves the feed.
function discard(key: string): void {
  drop([key]);
}

// Rows the feed is done with: their previews go back to the browser with them, but for the ones
// handed to the archived messages taking their place.
function drop(keys: readonly string[], handed: ReadonlySet<string> = new Set()): void {
  if (keys.length === 0) {
    return;
  }

  for (const url of previewsOf(outbox.value, keys)) {
    if (!handed.has(url)) {
      URL.revokeObjectURL(url);
    }
  }

  outbox.value = without(outbox.value, keys);
}


// A run that ended wrote its message and its judgements; the archive is asked again at once,
// and once more a moment later for whatever landed just after.
//
// The first read is what this answers with, and the row standing for the round waits on it: that
// row gives its place up only once the answer is in the feed to take it, so the conversation is
// never short by the row's height in between. Everything after that read — holding the feed at
// the bottom, and the second read — happens once the row has changed hands.
async function settle(): Promise<void> {
  await roomFeed.refresh();

  void follow();
}

async function follow(): Promise<void> {
  await followAfterRender();

  setTimeout(() => void roomFeed.refresh(), 2000);
}

// What is watched is the height of the feed itself rather than a list of the things that change
// it. A list has to be added to every time something new is put at the end of this feed, and
// nothing says so when it is not: the line that says a job is running was left out of one, and a
// reader who opened the room at the newest message was pushed that line's height off the end a
// moment later, for as long as they did not scroll. The height answers for all of them at once,
// including whatever is put here next.

// Every one of these is registered only while choosing. A registered shortcut takes its key
// from the page whether it does anything with it or not, so one standing all the time is one
// the browser never sees: Esc would be taken from the message menu — a menu that cannot be
// closed is a trap — and copy and select-all would be taken from the words on the screen, which
// is how a room full of text came to be uncopyable.
const whileChoosing = (run: () => void) => ({ usingInput: false, handler: run });

defineShortcuts(
  computed(() =>
    selecting.value
      ? {
          // An Esc that is the back gesture closing what floats over the room is that layer's alone.
          escape: () => {
            if (!isBackEscape()) {
              stopSelecting();
            }
          },
          meta_c: whileChoosing(() => void copySelected()),
          ctrl_c: whileChoosing(() => void copySelected()),
          meta_a: whileChoosing(() => chooseAll(true)),
          ctrl_a: whileChoosing(() => chooseAll(true))
        }
      : {}
  )
);

onMounted(async () => {
  const element = scroller();

  // Both boxes, because the end of the feed moves under the reader either way: the conversation
  // grows, or the window the conversation is read through gets shorter. A phone's keyboard does
  // the second — the shell is laid out from what is actually visible. The bars floating over the
  // conversation do it without either box changing size, so they are watched below.
  const content = feedRef.value?.$el;

  if (element !== null && content !== undefined) {
    // A conversation, not a log: a new part is read from its first line, and rises into view, while
    // what stood as the reader came to the end keeps them there however late it sizes itself.
    bottom = followBottom(element, content, {
      away: () => roomFeed.newer.value,
      ...readsFromFirstLine(scroller),
      smooth: () => !opening,
      onAway: (away) => {
        awayFromEnd.value = away;
      },
      // A message is what a reader opens, folds or loads a picture into; one still on its way is not held, as the
      // kept line that takes its place changes it by no doing of the reader's (docs/web.md, 「Scroll anchoring」).
      anchorOf: (target) => (target instanceof Element ? target.closest("[data-row]:not([data-pending])") : null)
    });
    releaseFullscreen = keepPlace(element, fullscreenPlace);
    element.addEventListener("scroll", onScroll, { passive: true });

    const settled = (): void => {
      opening = false;
    };

    for (const kind of ["pointerdown", "wheel", "touchstart", "keydown"]) {
      element.addEventListener(kind, settled, { once: true, passive: true });
    }
  }

  // Whose room this is comes from the bot, and the queue's panel and the header's way into it
  // both hang on the answer, so it is asked for first and not waited on. Behind a hundred
  // messages the ask would otherwise leave the way in missing for as long as the room takes to
  // lay itself out, which on a phone is seconds. A member's screen is told nothing of the bot (docs/web.md,
  // 「Access」), so only the administrator's asks.
  if (administrator.value) {
    void readControl();
  }

  // Where the room opens is settled before it is first drawn (docs/web.md, 「Room screen」): a room its
  // address opens at a message reads the stretch around it first. Any other room asks for its end at
  // once, beside the room list that carries the reader's read mark, and opens at its first unread
  // message in that page where the page holds it, around it where it does not, and at its end where
  // nothing is unread. The markdown renderer and the message reading are fetched beside them, so no row is laid out as plain
  // text first. A message that cannot be read around opens the room at its end.
  const asked = messageOfQuery(route.query.at);
  const endRead = asked === null ? roomFeed.readEnd() : null;
  // The message reading comes with it: a reply drawn as plain text first would shorten when it is read.
  const renderer = loadMarkdownRenderer()
    .then((loaded) => loaded?.loadMessageReader())
    .catch(() => undefined);
  // The opening position is set while the scroll container is unseen, so neither the rows nor the
  // bar's own thumb is seen moving from the top to the place the room opens at.
  const hidden = (on: boolean): void => {
    if (element !== null) {
      element.style.visibility = on ? "hidden" : "";
    }
  };

  let placed = false;

  if (endRead === null) {
    await renderer;
    hidden(true);
    placed = asked !== null && (await openAt(asked, true));
  } else {
    const [end] = await Promise.all([endRead.catch(() => null), roomsSettled(), renderer]);
    const first = firstUnread();

    if (first !== null && end?.messages.some((message) => message.messageId === first) !== true) {
      hidden(true);
      placed = await openAt(first, false);
    }
  }

  if (!placed) {
    hidden(true);
    await roomFeed.load(endRead ?? undefined);
    await scrollToBottom();

    if (asked === null) {
      await standAtFirstUnread();
    }
  }

  // The number led to another room, whose screen takes this one's place.
  if (following !== null && (await following)) {
    return;
  }

  opened.value = true;
  await nextTick();
  hidden(false);
  letGoOfAsked();

  // The room's pins stand beside the room, not in the feed, so they are read beside the feed.
  void readPins();

  if (writable.value) {
    await restoreOutbox();
  }
});

// A message the address comes to name while the room stands — the playing bar pressed in its own
// room — is gone to the way a pressed quote is. An address naming another room is that room's.
watch(
  () => (Number(route.params.chatId) === chatId ? route.query.at : undefined),
  async (at) => {
    const asked = messageOfQuery(at);

    if (asked === null || !opened.value) {
      return;
    }

    await jumpTo(asked);
    letGoOfAsked();
  }
);

// Once gone to, the message is taken off the address, so a reload, a tab the browser restores or a
// step back opens the room as any room opens rather than at a message long since read past.
function letGoOfAsked(): void {
  if (Number(route.params.chatId) === chatId && route.query.at !== undefined) {
    void router.replace({ query: { ...route.query, at: undefined } });
  }
}

// The bars' heights, read whenever either changes size or comes and goes; a reader at the end stays
// at the end as they do, at once, since nothing new has arrived. The top bar's room is its resting
// height alone: the choosing row it grows by lies over the conversation, so the conversation keeps
// its place through choosing, and only what holds to the top steps down by the row. The row stands
// laid out whether choosing or not, and the bar grows by a transform, which changes no size: so
// these are read when the bars truly change size, never frame by frame as choosing opens or closes.
let barSizes: ResizeObserver | null = null;

function readBars(): void {
  headHeight.value = Math.ceil((roomNavbar.value?.getBoundingClientRect().height ?? 0) + (roomStage.value?.getBoundingClientRect().height ?? 0));
  chooseHeight.value = chooseRow.value?.getBoundingClientRect().height ?? 0;
  footHeight.value = Math.ceil(composerFoot.value?.offsetHeight ?? 0);

  const foot = composerFoot.value;
  const send = foot?.querySelector("form [type='submit']")?.getBoundingClientRect();

  if (foot !== null && foot !== undefined && send !== undefined) {
    wayDownEnd.value = Math.round(foot.getBoundingClientRect().right - send.right);
  }

  void nextTick(() => bottom?.keep());
}

// The typing band coming and going changes the room under the conversation as a bar does, so a reader at the end stays
// there.
watch(typingBand, () => void nextTick(() => bottom?.keep()));

onMounted(() => {
  barSizes = new ResizeObserver(readBars);

  watch(
    [roomHead, composerFoot],
    (bars, before) => {
      for (const bar of before ?? []) {
        if (bar !== null && bar !== undefined) {
          barSizes?.unobserve(bar);
        }
      }

      for (const bar of bars) {
        if (bar !== null && bar !== undefined) {
          barSizes?.observe(bar);
        }
      }

      readBars();
    },
    { immediate: true, flush: "post" }
  );
});

onBeforeUnmount(() => {
  barSizes?.disconnect();
  const element = scroller();

  element?.removeEventListener("scroll", onScroll);
  releaseFullscreen?.();
  releaseFullscreen = null;
  bottom?.stop();
  bottom = null;
});

// A message landing in this room is the one thing the room learns of no other way. Its own run
// reads the feed back as it settles and a judgement arrives whole on the stream, but a message
// written into the archive — someone speaking here, or an answer sent from somewhere else — is
// news and nothing more.
//
// The news names the message, so news is answered by reading that message and not the end of the
// room again: a fast room said a hundred rows a minute at the screen for the sake of one. The
// other two causes are not news — a stream that came back missed whatever happened while it was
// down, and the clock only runs while there is no stream at all — so neither of them knows what
// it is missing, and both read the page.
useLiveRefresh(
  (cause, event) => {
    if (cause !== "event") {
      void refreshFeed();

      return;
    }

    void catchUpFeed(event?.messageId ?? null);

    // An act the record kept on a message may have set or taken off its pin, so the room's pins are read again.
    if (event?.type === "message-changed") void readPins();
  },
  {
    // A message kept, and an act the record kept on one: a reaction, a pin, an edit or a delete.
    on: ["message", "message-changed"],
    where: (event) => event.chatId === chatId,
    everyMs: POLL_INTERVAL_MS
  }
);

// Whether the bot is there decides what this room may do. A round that ended anywhere is the bot
// answering, so that is when it is asked again. It moves only the box a member is not given.
if (administrator.value) {
  useLiveRefresh(() => void readControl(), { on: ROUND_ENDED, everyMs: POLL_INTERVAL_MS });
}

async function refreshFeed(): Promise<void> {
  await roomFeed.refresh();

  await followAfterRender();
}

// A room whose record was cleared, here or from another device, holds none of what the screen shows: the feed and the
// pins are read again from nothing.
useLiveRefresh(
  (cause) => {
    if (cause !== "event") return;

    void roomFeed.restart();
    void readPins();
  },
  { on: ["room-cleared"], where: (event) => event.chatId === chatId }
);

// The same, for the news that named one message. A reader standing back in the room is left
// where they stand either way: what arrives is added at the end, and only a reader already at
// the end is carried along.
async function catchUpFeed(messageId: ExactMessageId | null): Promise<void> {
  await roomFeed.catchUp(messageId);

  await followAfterRender();
}
</script>
