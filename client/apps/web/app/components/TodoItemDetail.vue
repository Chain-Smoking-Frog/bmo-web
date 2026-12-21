<template>
  <!-- One row's detail, whole, over the list rather than inside it. A row carries an
       instruction, an account, a talk and every button that acts on it, and at the width this
       panel stands in, opening that under the row pushes the rest of the queue off the screen.
       So it is read the way every other long thing in this console is read: in the middle of a
       wide screen, up from the bottom edge of a narrow one, scrolling inside a shell of a fixed
       height.

       Only the panel a person is actually looking at draws it. Both panels are mounted on a
       narrow screen — the aside is hidden by a class rather than unmounted — and a dialog is
       teleported out of the layout, so the hidden one's would stand on the screen just as
       plainly as the drawer's, and both would push an entry of their own onto the back stack. -->
  <component
    :is="narrow ? UDrawer : UModal"
    v-if="shows"
    v-bind="detailShell"
    :open="detailOpen"
    :dismissible="narrow ? closeGuard.dismissible.value : true"
    @update:open="(standing: boolean) => (standing ? (detailOpen = true) : askedClose())"
    @close:prevent="askedClose()"
  >
    <template #content>
      <!-- Where the tabs stand as one row, the head, the row and the tab shown are one scroll whose row holds to its top,
           and the scroll is the size container the talk takes its height from (docs/web.md, the TODO modal). -->
      <div class="flex h-full min-h-0 flex-col" :class="twoColumns ? '' : 'overflow-y-auto overscroll-contain [container-type:size]'" data-item-scroll>
        <!-- The document's head (docs/web.md, the TODO modal), in rows: the number and the title on one row at the top
             with the create button before the close; then the state chip and the question badge on a row of their own
             under the title; then what the item waits for; and last the item's facts, the run log's line over one
             wrapping line of the approval line's names and values and the assignment's. The narrow sheet, which has
             one column, stands the approval line alone there, and the assignment heads the manage tab. -->
        <div class="flex shrink-0 flex-col gap-2 border-b border-default px-4 pt-2 pb-3" data-item-head>
          <!-- The title takes the row's width and wraps onto as many lines as it needs; the buttons hold to the row's
               top, so the close mark stays at the head's top right corner however tall the title grows. -->
          <div class="flex min-w-0 items-start gap-2" data-item-top>
            <!-- First in the source so the dialog opens with the focus on the close, which the row puts at its right end. -->
            <span class="order-last inline-flex shrink-0">
              <ShellClose size="sm" data-item-close @close="void closeGuard.leave()" />
            </span>

            <!-- The title a job filed in a worker's language is read in the reader's own, its line over the number and
                 the title putting the title as filed back (docs/web.md, 「The original, and its translation in its
                 place」). -->
            <div class="min-w-0 grow basis-1/2 self-center" data-item-heading>
              <TranslatedText :text="openedItem?.title ?? ''">
                <template #default="{ text }">
                  <div class="flex min-w-0 items-baseline gap-2">
                    <span class="shrink-0 text-sm tabular-nums text-muted">#{{ openedItem?.id }}</span>
                    <h2 class="min-w-0 flex-1 text-xl font-semibold break-words text-highlighted" data-item-title>{{ text }}</h2>
                  </div>
                </template>
              </TranslatedText>
            </div>

            <!-- The dialog's one add, a new item raised out of the unfinished note, belongs to this row and stands just
                 before the close mark at the row's own button size (docs/web.md, the add that belongs to a row). -->
            <UTheme v-if="openedItem !== null && openedItem.unfinished !== null" :props="ROW_BUTTONS">
              <CreateButton contained class="shrink-0" :label="$t('todo.action.create_item')" @click="startRaise(openedItem.id)" />
            </UTheme>
          </div>

          <!-- The item's state on a row of its own under the title, the chip first and the question badge beside it,
               left at the head's left edge at every width (docs/web.md, the TODO modal): the chip says what the item
               is now, and the rows under it say what holds it, so it stands above them. -->
          <div v-if="openedItem !== null" class="flex min-w-0 flex-wrap items-center gap-2 text-sm" data-item-state>
            <!-- Where a job of the item stands to be read, its state is pressed for that job's log, as the line's job log
                 entry is (docs/web.md, the TODO panel): a chip like the state it stands for, among the chips beside
                 it. -->
            <UTooltip v-if="jobLogStands(openedItem.place)" :text="$t('todo.action.job_log')">
              <ChipButton
                :color="stateColour(openedItem)"
                :icon="stateIcon(openedItem)"
                :ui="{ leadingIcon: stateIconClass(openedItem) }"
                :label="stateLabel($t, openedItem)"
                data-item-state-log
                @click="emit('log', openedItem)"
              />
            </UTooltip>
            <UBadge v-else :color="stateColour(openedItem)" variant="subtle" size="sm" :icon="stateIcon(openedItem)" :ui="{ leadingIcon: stateIconClass(openedItem) }">
              {{ stateLabel($t, openedItem) }}
            </UBadge>

            <!-- Its job waits on the owner's answer: pressed, the card it is answered on comes into view. -->
            <TodoQuestionBadge :questions="waitingQuestions" @press="showQuestion" />
          </div>

          <!-- What its job under way waits for, on a line of its own under the head's state row, in the same words the row
               says it, with every thing the wait stands on listed beneath: how far its runner says it has come, when its
               log last grew, and how long it has stood (docs/web.md, the TODO panel's section). -->
          <JobWaitLine v-if="openedItem !== null && jobWaits(openedItem.place.jobWaiting)" :item="openedItem" query="" detail />

          <!-- A send standing without progress, or one failing the same check again over a checkout that did not
               change, on a line of its own under the wait in the warning tone. -->
          <JobStuckLine v-if="openedItem !== null && jobStuck(openedItem.place)" :item="openedItem" query="" detail />

          <!-- What this item was set to wait for, on a line of its own under the head's state row (docs/web.md, the TODO
               modal): one line per part of the condition, in the order whoever set it waiting wrote them, the item a part
               names pressed opening that item, and the note left beside them as it was written. Its words are the
               console's own, made from the parts the agency read off the labels (`#shared/queue-standing`), so the
               label is never split here. -->
          <dl v-if="openedWait !== null" class="flex flex-col gap-1 text-sm" data-item-wait>
            <div v-if="openedWait.lines.length > 0" class="flex min-w-0 gap-2">
              <dt class="shrink-0 text-muted">{{ $t("todo.label.wait_condition") }}</dt>
              <dd class="flex min-w-0 flex-col gap-1">
                <p v-for="(one, place) in openedWait.lines" :key="place" class="flex min-w-0 flex-wrap items-baseline gap-x-2" data-item-wait-line>
                  <UButton
                    v-if="one.item !== null"
                    size="sm"
                    variant="link"
                    class="min-w-0 p-0 text-left"
                    :label="one.said"
                    data-item-wait-open
                    @click="void openWaited(one.item)"
                  />
                  <span v-else class="min-w-0 break-words text-highlighted">{{ one.said === "" ? one.form : one.said }}</span>
                  <span v-if="one.item !== null" class="min-w-0 break-words text-muted">{{ one.form }}</span>
                  <span v-if="one.come !== null" class="shrink-0 break-words text-muted">{{ one.come }}</span>
                </p>
              </dd>
            </div>
            <div v-if="openedWait.note !== null" class="flex min-w-0 gap-2">
              <dt class="shrink-0 text-muted">{{ $t("todo.label.wait_note") }}</dt>
              <dd class="min-w-0 break-words text-highlighted" data-item-wait-note>{{ openedWait.note }}</dd>
            </div>
          </dl>

          <!-- A stopped order at the head of its worker's queue, whole: what stopped it, its place and
               why it waits, and how many times it failed. The card in the queue says the place alone. -->
          <dl v-if="openedStop !== null" class="flex flex-col gap-1 text-sm">
            <div v-if="openedStop.reason !== null" class="flex min-w-0 gap-2">
              <dt class="shrink-0 text-muted">{{ $t("todo.label.stop_reason") }}</dt>
              <dd class="min-w-0 break-words text-highlighted">{{ openedStop.reason }}</dd>
            </div>
            <div class="flex min-w-0 gap-2">
              <dt class="shrink-0 text-muted">{{ openedStop.place }}</dt>
              <dd class="min-w-0 break-words text-highlighted">{{ openedStop.why }}</dd>
            </div>
          </dl>
          <p v-if="openedStop !== null && openedStop.failures > 0" class="text-sm text-warning tabular-nums">
            {{ $t("todo.label.stop_failures", { n: countText(openedStop.failures) }) }}
          </p>

          <!-- The item's facts as one head, each name beside its value with no box round any of them: how long it took,
               across every run, the phases it was divided into and what the run went to inside them — or which run is
               going, or that none has — with its figures and stamps never parted at a dot and the time record under
               them; then one wrapping line of the approval line's pairs and, where the dialog has two columns, the
               assignment's. -->
          <div v-if="openedItem !== null" class="flex min-w-0 flex-col gap-2" data-item-facts>
            <div data-item-run-log>
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-item-run-line>
                <dl class="flex min-w-0 items-center gap-2">
                  <dt class="shrink-0 text-muted">{{ $t("todo.title.run_log") }}</dt>
                  <dd v-if="jobRecordLine($t, ranItem ?? openedItem) !== null" class="min-w-0 text-muted">{{ jobRecordLine($t, ranItem ?? openedItem) }}</dd>
                </dl>
                <ItemRunFigures :job="lastJob" :running="jobGoingOn(openedItem.place.state)" :times="lastJobTimes" />
              </div>
              <TodoTime :item="ranItem ?? openedItem" :figures="itemRuns?.figures ?? null" />
            </div>

            <div class="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1">
              <TodoApprovalLine :cells="approvalLine" />
              <TodoAssignFields v-if="twoColumns" v-bind="assignment" shape="line" @agent="(chosen: ItemAssignment) => void setAgent(openedItem!.id, chosen)" @worker="(chosen: string) => assignWorker(openedItem!.id, chosen)" />
            </div>
          </div>
          <!-- The approval line stands on what was read; where the approvals could not be read it says so here. -->
          <div v-if="openedItem !== null && approvalsFailure !== null" class="flex flex-wrap items-center gap-2 text-sm">
            <p class="text-error">{{ approvalsFailure }}</p>
            <UButton size="sm" color="neutral" variant="subtle" @click="loadApprovals(openedItem.id)">{{ $t("common.action.refresh") }}</UButton>
          </div>
        </div>

        <!-- The body is two parts, each a set of tabs: on the left the request's own words, which stand first and are
             where every item opens, then the result of an item that has ended, what has happened to it and what the
             work is told; on the right the talk about it and what he does to it. Where the dialog is narrow the tabs
             stand as one row over one scroll. -->
        <div v-if="openedItem !== null" class="flex flex-1 flex-col lg:min-h-0 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)] lg:grid-rows-[minmax(0,1fr)]">
          <!-- The one row holds to the scroll's top once it reaches it. The tabs' own root is positioned for its
               indicator, so the row is held by a box of its own around it. -->
          <div v-if="!twoColumns" class="sticky top-0 z-10 shrink-0 bg-default" data-item-tabs>
            <UTabs
              v-model="singleTab"
              @update:model-value="pressedTab"
              :items="detailTabs"
              :content="false"
              color="neutral"
              variant="link"
              size="sm"
              :class="['h-10 px-2', TAB_ROW_LINE]"
              :ui="TAB_ROW_UI"
              :aria-label="$t('todo.aria.item_view')"
            />
          </div>

          <div v-if="twoColumns || leftTabs.some((one) => one.value === singleTab)" class="flex flex-1 flex-col" :class="twoColumns ? 'min-h-0' : ''">
            <UTabs
              v-if="twoColumns"
              v-model="leftTab"
              @update:model-value="pressedTab"
              :items="leftTabs"
              :content="false"
              color="neutral"
              variant="link"
              size="sm"
              :class="['h-10 shrink-0 px-2', TAB_ROW_LINE]"
              :ui="TAB_ROW_UI"
              :aria-label="$t('todo.aria.item_body')"
            />

            <div class="flex flex-1 flex-col gap-4 px-4 py-3" :class="twoColumns ? 'min-h-0 overflow-y-auto overscroll-contain' : ''" data-item-body>
              <!-- How the item ended, standing behind its own words: every report kept of it but its hold reasons, the
                   closing one first, and what it left behind, each whole and never folded, so the item reads as the report of itself.
                   Each report stands in its original with its translation a press away. -->
              <section v-if="shownLeft === 'result'" class="flex min-w-0 flex-col gap-4" :aria-label="$t('todo.label.result')">
                <TodoReportCard v-for="report in resultReports" :key="report.id" :report="report" />

                <!-- What the work left behind, exactly as the closing job wrote it, and what is
                     done about it. Resolving never takes those words off the row: what it adds is
                     when the outstanding note stopped being outstanding and the one line that says
                     why, under a line in the note's own cell. The boxes stand with the note rather
                     than under the manage tab because both are written about these words, and a box
                     on another tab is written blind. -->
                <div
                  v-if="openedItem.unfinished !== null"
                  class="rounded-md border p-3"
                  :class="canResolve(openedItem) ? 'border-warning/30 bg-warning/5' : 'border-default bg-elevated/40'"
                >
                  <p class="text-sm font-medium" :class="canResolve(openedItem) ? 'text-warning' : 'text-muted'">
                    {{ unfinishedLabel($t, openedItem) }}
                  </p>
                  <MarkdownText :text="openedItem.unfinished" class="mt-1 text-sm text-highlighted" />

                  <div v-if="openedItem.unfinishedResolvedAt !== null" class="-mx-3 mt-4 border-t border-default px-3 pt-4">
                    <p class="text-sm font-medium text-success">{{ $t("todo.label.resolved_at", { time: formatStamp(openedItem.unfinishedResolvedAt) }) }}</p>
                    <MarkdownText :text="openedItem.unfinishedResolution ?? ''" class="mt-1 text-sm text-muted" />
                  </div>

                  <!-- What is done about the note stands with the note: saying why it no longer
                       holds, or raising a strand of it as a row of its own. Both are written
                       against the words themselves, which is what they answer. -->
                  <template v-if="openedItem.unfinishedResolvedAt === null">
                    <GrowingTextarea
                      v-model="why"
                      class="mt-4"
                      :rows="2"
                      size="sm"
                      :maxlength="RESOLUTION_LIMIT"
                      :placeholder="$t('todo.placeholder.resolve_reason')"
                      :aria-label="$t('todo.aria.resolve_reason')"
                    />

                    <div class="mt-2 flex justify-end">
                      <UButton
                        size="sm"
                        color="warning"
                        variant="subtle"
                        icon="i-material-symbols-done-all"
                        :label="$t('todo.label.unfinished_resolved')"
                        :disabled="why.trim() === ''"
                        :loading="busy.has(busyKey(openedItem.id, 'resolve'))"
                        @click="resolve(openedItem.id)"
                      />
                    </div>
                  </template>

                  <!-- A strand of the note that is still real work becomes a row of its own. Which strand this
                       is is his to say: he picks it among the note's numbered strands, or takes the note whole, and
                       writes what it is. The note resolves on its own once the rows raised from it are done and
                       take up every strand. The form opens from the head's create button and stands nothing here
                       until then. -->
                  <div v-if="raising.has(openedItem.id)" class="-mx-3 mt-4 border-t border-default px-3 pt-4">
                    <UInput
                      ref="raiseTitleBox"
                      v-model="raiseTitle"
                      class="w-full"
                      size="sm"
                      :maxlength="RAISE_TITLE_LIMIT"
                      :placeholder="$t('todo.label.new_title')"
                      :aria-label="$t('todo.label.new_title')"
                    />

                    <!-- What the new row is to reach, and what stands around it. The note's own words go with the
                         row as the words it was asked in, so nothing here repeats them (docs/web.md, the TODO
                         panel's section). -->
                    <GrowingTextarea
                      v-model="raiseGoal"
                      class="mt-2"
                      :rows="2"
                      size="sm"
                      :maxlength="RAISE_LIMIT"
                      :placeholder="$t('todo.placeholder.new_goal')"
                      :aria-label="$t('todo.aria.new_goal')"
                      data-raise-goal
                    />

                    <GrowingTextarea
                      v-model="raiseBackground"
                      class="mt-2"
                      :rows="2"
                      size="sm"
                      :maxlength="RAISE_LIMIT"
                      :placeholder="$t('todo.placeholder.new_background')"
                      :aria-label="$t('todo.aria.new_background')"
                      data-raise-background
                    />

                    <!-- Which numbered strands of this note the row takes up, named by bmo-job's from-todo label so the
                         note resolves once its rows are done; none picked takes the note up whole. A note that numbers
                         no strands is one, and stands no chooser. -->
                    <div v-if="strandChoices.length > 0" class="mt-2 flex flex-wrap items-center gap-2">
                      <span class="text-sm text-muted">{{ $t("todo.label.strands") }}</span>

                      <ChoiceSelect
                        v-model="raiseStrands"
                        :content="{ align: 'start' }"
                        :items="strandChoices"
                        value-key="value"
                        multiple
                        size="sm"
                        class="min-w-40 max-w-full"
                        :placeholder="$t('todo.placeholder.strands')"
                        :aria-label="$t('todo.aria.strands')"
                        data-raise-strands
                      />
                    </div>

                    <!-- One strand of work is often left in two notes at once: #164 came out of
                         both #87 and #88. The row he is standing on is always a source and says
                         so as a fixed chip; the rest he names here, out of the notes still
                         standing, read as the form opens, each by its numbered strands or whole.
                         What he picks rides onto the new row, and each of those notes settles when
                         the rows raised from it are done and take up every strand. -->
                    <div class="mt-2 flex flex-wrap items-center gap-2">
                      <span class="text-sm text-muted">{{ $t("todo.label.sources") }}</span>
                      <UBadge color="neutral" variant="subtle" size="sm" :label="`#${openedItem.id}`" />

                      <ChoiceSelect
                        v-model="raiseSources"
                        :content="{ align: 'start' }"
                        :items="otherNotes(openedItem.id)"
                        :loading="openNotes === null"
                        value-key="value"
                        multiple
                        size="sm"
                        class="min-w-40 max-w-full"
                        :placeholder="$t('todo.placeholder.more_sources')"
                        :aria-label="$t('todo.aria.more_sources')"
                        data-raise-sources
                      />
                    </div>

                    <div class="mt-2 flex flex-wrap justify-end gap-2">
                      <UButton
                        size="sm"
                        color="primary"
                        variant="subtle"
                        icon="i-material-symbols-playlist-add"
                        :label="$t('todo.action.submit_for_approval')"
                        :disabled="raiseTitle.trim() === '' || raiseGoal.trim() === ''"
                        :loading="busy.has(busyKey(openedItem.id, 'raise'))"
                        @click="raise(openedItem.id)"
                      />
                      <UButton
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        :label="$t('todo.action.give_up')"
                        @click="closeRaise(openedItem.id)"
                      />
                    </div>
                  </div>
                </div>
              </section>

              <!-- What became of the item and how its work was examined (docs/web.md, the progress tab): why it was held,
                   its work's steps, the question its job waits on, the merge, what its questions became, and then every entry of
                   its review, the newest first, each whole, a rejection in the warning colour so its reasons
                   read apart from the rest. -->
              <section v-else-if="shownLeft === 'progress'" class="flex min-w-0 flex-col gap-3" :aria-label="$t('todo.label.progress')">
                  <TodoReportCard v-for="report in holdReports" :key="report.id" :report="report" />

                  <section class="min-w-0 rounded-md border border-default p-3" :aria-label="$t('todo.title.coworkers')">
                    <p class="text-sm font-medium">{{ $t("todo.title.coworkers") }}</p>
                    <p v-if="figuresLine !== ''" class="mt-1 text-sm text-muted tabular-nums" data-item-figures>{{ figuresLine }}</p>
                    <!-- The plan the item's latest job laid out of its own, on the console's one stepper. -->
                    <StageStepper v-if="plannedStages.length > 0" class="mt-2" :stages="plannedStages" :label="$t('todo.title.coworkers')" data-item-plan />
                    <EmptyState v-else class="mt-1" :text="$t('todo.status.no_coworkers')" />
                  </section>

                  <TodoJobRecord :jobs="itemJobs" :now="now" :reading="runsReading" @open="(job: ItemJob, stage?: number) => emit('job-log', job, stage)" @reread="void readRuns()" />

                  <TodoWorkspace :item-id="openedItem.id" :title="openedItem.title" :standing="workspaceStanding" @changed="void readRuns()" />

                  <!-- The question its job waits on the owner's answer to, first of what the tab reads and answered
                       here (docs/web.md, 「A job standing on a question says so where the owner looks」): the same card the
                       questions window stands, so there is one card to answer with. The chip that asks for it brings it
                       into view. -->
                  <div v-if="waitingQuestions.length > 0" ref="questionPlace" :class="twoColumns ? 'scroll-mt-3' : 'scroll-mt-13'" data-item-question>
                    <QuestionAsk :only="openedItem.id" @chat="emit('chat')" />
                  </div>

                  <!-- The merge on both sides: the item this one's work went to, and the items whose
                       work this one carries. Each number opens that item. -->
                  <div v-if="openedItem.mergedInto !== null || openedItem.mergedFrom.length > 0" class="rounded-lg border border-default p-3">
                    <p class="text-sm font-medium text-muted">{{ $t("todo.label.field_merged") }}</p>
                    <template v-if="openedItem.mergedInto !== null">
                      <p class="mt-1 flex min-w-0 items-start gap-2 text-sm">
                        <UButton
                          size="sm"
                          variant="link"
                          class="shrink-0 p-0 tabular-nums"
                          :label="`#${openedItem.mergedInto}`"
                          @click="openLinked(openedItem.mergedInto)"
                        />
                        <span class="min-w-0 flex-1 break-words text-highlighted">{{ titleRead(openedItem.mergedIntoTitle) }}</span>
                      </p>
                      <p class="mt-1 text-sm text-muted">{{ mergedLine($t, openedItem, formatStamp) }}</p>
                    </template>
                    <ul v-if="openedItem.mergedFrom.length > 0" class="mt-1 flex flex-col gap-2">
                      <!-- Each merged item's number and title on a line of their own, and how it stands on a row under it. -->
                      <li v-for="one in openedItem.mergedFrom" :key="one.id" class="flex min-w-0 flex-col gap-1 text-sm">
                        <p class="flex min-w-0 items-start gap-2">
                          <UButton size="sm" variant="link" class="shrink-0 p-0 tabular-nums" :label="`#${one.id}`" @click="openLinked(one.id)" />
                          <span class="min-w-0 flex-1 break-words text-highlighted">{{ titleRead(one.title) }}</span>
                        </p>
                        <div class="flex">
                          <UBadge :color="one.done ? 'success' : 'neutral'" variant="subtle" size="sm">{{ one.done ? $t("todo.label.state_done") : $t("todo.label.state_merged") }}</UBadge>
                        </div>
                      </li>
                    </ul>
                  </div>

                  <!-- What each of the item's questions became once it is settled, in the words it was settled on. -->
                  <div v-for="card in settledQuestionsOf(openedItem.id)" :key="card.id" class="rounded-md border p-3" :class="questionTone(card)">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <p class="text-sm font-medium">{{ $t("todo.title.questions") }}</p>
                      <p class="text-sm">{{ card.status }}</p>
                    </div>

                    <MarkdownText :text="card.question" class="mt-1 text-sm text-muted" />

                    <p v-if="card.answer !== null" class="mt-1 text-sm break-words text-highlighted">→ {{ card.answer }}</p>
                  </div>

                  <div v-if="settledFailure !== null" class="flex flex-col gap-2 rounded-md border border-default p-3">
                    <p class="text-sm text-error">{{ settledFailure }}</p>
                    <UButton class="self-end" size="sm" color="neutral" variant="subtle" :loading="settledLoading" @click="loadSettled(openedItem.id)">{{ $t("common.action.refresh") }}</UButton>
                  </div>

                <article
                  v-for="entry in newestReviews"
                  :key="entry.id"
                  class="rounded-md border p-3"
                  :class="entry.kind === 'rejection' ? 'border-warning/30 bg-warning/5' : entry.kind === 'accepted' ? 'border-success/30 bg-success/5' : 'border-default bg-elevated/40'"
                  data-review
                  :data-review-kind="entry.kind"
                >
                  <p class="flex flex-wrap items-center gap-x-2 text-sm">
                    <span class="font-medium" :class="entry.kind === 'rejection' ? 'text-warning' : entry.kind === 'accepted' ? 'text-success' : 'text-highlighted'">{{ receivedWord($t, REVIEW_KIND_LABELS, entry.kind) }}</span>
                    <span class="text-muted">{{ entry.stage === null ? $t("todo.label.review_final", { round: entry.round }) : $t("todo.label.review_stage", { stage: entry.stage, round: entry.round }) }}</span>
                    <span v-if="entry.check !== null" class="text-muted">{{ reviewCheckLabel($t, entry.check) }}</span>
                    <span class="text-muted tabular-nums">{{ formatStamp(entry.at) }}</span>
                    <span v-if="entry.actor !== ''" class="break-all text-muted">{{ entry.actor }}</span>
                  </p>
                  <!-- An entry whose body holds no letter and no figure — the dash a unit writes in place of
                       nothing — has said nothing, and the place says so rather than drawing the mark as the account. -->
                  <TranslatedText v-if="isWritten(entry.body)" :text="entry.body" class="mt-1" />
                  <p v-else class="mt-1 text-sm text-muted" data-review-empty>{{ $t("todo.message.review_no_body") }}</p>
                </article>
              </section>

              <section v-else-if="shownLeft === 'conversation'" class="flex min-w-0 flex-col gap-2" :aria-label="$t('todo.label.conversation')">
                <ContentSkeleton v-if="!itemTextsReady && !itemFailed" :rows="3" listClass="flex flex-col gap-2">
                  <div class="flex flex-col gap-2 rounded-md border border-default p-3">
                    <SkeletonLine width="w-24" />
                    <SkeletonText :lines="2" size="sm" lastWidth="w-2/3" />
                  </div>
                </ContentSkeleton>

                <div v-else-if="itemFailed" class="flex flex-wrap items-center justify-between gap-2" data-item-read-failure>
                  <p class="text-sm text-error">{{ $t("todo.error.item_read_failed", { id: openedItem.id }) }}</p>
                  <UButton size="sm" color="neutral" variant="subtle" :loading="itemReading" @click="void loadItem(openedItem.id)">{{ $t("common.action.refresh") }}</UButton>
                </div>

                <TodoInstruction v-else :item="openedItem" />

                <!-- Words added to an item that already stands. What he thinks of an hour into
                     the work is said here. The chat agent is the one that judges it and rewrites the item's own
                     words or its plan when the words ask for it, and the job working on the item hears the word as
                     words added to its send — widening no step of the plan it runs in and leaving the stage under
                     way as it is. So the words stand with what was said about the item, and the item's rewritten
                     words stand above them.

                     One lot of words said is a group, and so is the box that says one more, so
                     every pair of them stands on the one larger gap and the lines inside a lot
                     stand on the smaller. Written as one gap throughout, the box that adds a word
                     would stand off the last one said by exactly what separates two words said, and
                     read as one more of them. -->
                <div class="flex flex-col gap-4 rounded-lg border border-default p-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="text-sm font-medium text-muted">{{ $t("todo.title.notes") }}</p>
                    <p v-if="addedNotes.length > 0" class="text-sm text-muted">
                      {{ removedNotes.length > 0 ? $t("todo.label.notes_count_removed", { n: countText(standingNotes.length), removed: countText(removedNotes.length) }) : $t("todo.label.summary_queue", { n: countText(standingNotes.length) }) }}
                    </p>
                  </div>

                  <ContentSkeleton
                    v-if="notesLoading && notes.length === 0"
                    :rows="2"
                    listClass="flex flex-col gap-4"
                    :label="$t('todo.status.notes_loading')"
                  >
                    <div class="flex flex-col gap-2">
                      <SkeletonLine width="w-2/5" />
                      <SkeletonText :lines="2" size="sm" lastWidth="w-1/2" />
                    </div>
                  </ContentSkeleton>
                  <UButton v-if="noteFailure" class="self-end" size="sm" color="neutral" variant="subtle" @click="loadNotes(openedItem.id)">{{ $t("common.action.refresh") }}</UButton>
                  <EmptyState v-if="!notesLoading && addedNotes.length === 0 && !noteFailure" :text="$t('todo.status.no_notes')" />

                  <div v-else class="flex flex-col gap-4">
                    <div v-for="added in addedNotes" :key="added.id" class="flex flex-col gap-2">
                      <div class="flex items-center justify-between gap-2">
                        <p class="min-w-0 flex-1 text-sm text-muted">
                          <span class="font-medium text-primary">{{ added.author }}</span>
                          · {{ formatStamp(added.addedAt) }}
                          <!-- Whether the job that was running has actually been handed it. A note
                               nobody has been handed and one a run already holds are different
                               states of the same words, so they read differently on the screen. -->
                          <template v-if="added.deliveredAt !== null"> · {{ $t("todo.status.delivered_suffix") }}</template>
                          <!-- Taken back. The words stay where they were said, because what was
                               asked of the work is part of what the item is; nothing reads them
                               as an instruction again. -->
                          <template v-if="added.removedAt !== null"> · {{ $t("todo.label.removed_at", { time: formatStamp(added.removedAt) }) }}</template>
                        </p>

                        <UTooltip v-if="added.removedAt === null && confirmingNote !== added.id" :text="$t('common.action.delete')">
                          <UButton
                            size="sm"
                            color="error"
                            variant="ghost"
                            icon="i-material-symbols-delete-outline"
                            :aria-label="$t('common.action.delete')"
                            :disabled="busy.has(busyKey(openedItem.id, 'unappend'))"
                            @click="confirmingNote = added.id"
                          />
                        </UTooltip>
                      </div>

                      <MarkdownText :text="added.text" :class="['text-sm', added.removedAt === null ? 'text-highlighted' : 'text-muted line-through']" />

                      <!-- The press that cannot be taken back says so before it is made. Words a
                           change of the chat agent's handed to a running job may carry are in that run's
                           context and nothing here reaches into it: taking them back keeps them
                           out of every later reading and is the whole of what it does. -->
                      <div v-if="confirmingNote === added.id" class="flex flex-col gap-2">
                        <p v-if="added.carried" class="text-sm text-error">{{ $t("todo.message.note_delivered") }}</p>

                        <div class="flex flex-wrap justify-end gap-2">
                          <UButton
                            size="sm"
                            color="error"
                            icon="i-material-symbols-delete-outline"
                            :label="$t('todo.action.confirm_delete')"
                            :loading="busy.has(busyKey(openedItem.id, 'unappend'))"
                            @click="unappend(openedItem.id, added.id)"
                          />
                          <UButton
                            size="sm"
                            color="neutral"
                            variant="ghost"
                            :label="$t('common.action.cancel')"
                            :disabled="busy.has(busyKey(openedItem.id, 'unappend'))"
                            @click="confirmingNote = null"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <p v-if="noteFailure !== null" class="text-sm text-error">{{ noteFailure }}</p>

                  <!-- A finished item is one nobody is working on and nobody will be handed
                       anything for, so there is nothing to add to it: what it carries still reads,
                       and the box is not there. -->
                  <ChatInput
                    v-if="!openedItem.done && openedItem.mergedInto === null"
                    v-model="noteText"
                    :placeholder="$t('todo.placeholder.note')"
                    :maxlength="APPEND_LIMIT"
                    :busy="busy.has(busyKey(openedItem.id, 'append'))"
                    @submit="append(openedItem.id)"
                  />
                </div>
              </section>

              <template v-else-if="shownLeft === 'order'">
                <ContentSkeleton v-if="!itemTextsReady && !itemFailed" :rows="1" listClass="flex flex-col gap-2">
                  <div class="rounded-md border border-default p-3">
                    <SkeletonLine width="w-24" />
                    <SkeletonText :lines="2" size="sm" lastWidth="w-2/3" />
                  </div>
                </ContentSkeleton>

                <div v-else-if="itemFailed" class="flex flex-wrap items-center justify-between gap-2" data-item-read-failure>
                  <p class="text-sm text-error">{{ $t("todo.error.item_read_failed", { id: openedItem.id }) }}</p>
                  <UButton size="sm" color="neutral" variant="subtle" :loading="itemReading" @click="void loadItem(openedItem.id)">{{ $t("common.action.refresh") }}</UButton>
                </div>

                <!-- The item's brief: the one text of a row raised before an item's own words were three, the chat
                     agent's organized instruction, written once in the original a job reads and standing in that
                     original with its translation a press away. A row raised after carries no brief and stands no
                     block for one: its goal is read on the request's own words. Under the brief, each change the chat
                     agent made to it, with when, and whether the job running then has been handed it. -->
                <div v-else-if="openedItem.instruction.trim() !== ''" class="flex flex-col gap-4 rounded-lg border border-default p-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="text-sm font-medium text-muted">{{ $t("todo.title.brief") }}</p>
                  </div>

                  <TranslatedText :text="openedItem.instruction" />

                  <div v-if="briefChanges.length > 0" class="flex flex-col gap-4">
                    <p class="text-sm font-medium text-muted">{{ $t("todo.title.brief_changes") }}</p>

                    <div v-for="change in briefChanges" :key="change.id" class="flex flex-col gap-2">
                      <p class="text-sm text-muted">
                        {{ formatStamp(change.addedAt) }} · {{ changeHanded(change) }}
                      </p>
                      <TranslatedText :text="change.text" />
                    </div>
                  </div>
                </div>

                <!-- What the work itself was told: every job that carried the item, newest first, each standing the
                     words it was started on — the same reading the work view's work order stands, with the English
                     its worker was handed where that says something else — and under them the sentence its plan wrote
                     for each of its stages (docs/web.md, the TODO modal's section). The words are read off the job
                     service and the agency the first time the tab is opened; a read that cannot be made says so with
                     the press that asks for it again, and is never shown as no instruction. -->
                <div class="flex flex-col gap-4 rounded-lg border border-default p-3" data-item-order-jobs>
                  <p class="text-sm font-medium text-muted">{{ $t("todo.title.job_instructions") }}</p>

                  <ContentSkeleton
                    v-if="orderReading && orderRead === null"
                    :rows="1"
                    listClass="flex flex-col gap-2"
                    :label="$t('todo.status.order_loading')"
                  >
                    <div class="rounded-md border border-default p-3">
                      <SkeletonLine width="w-24" />
                      <SkeletonText :lines="2" size="sm" lastWidth="w-2/3" />
                    </div>
                  </ContentSkeleton>

                  <div v-else-if="orderFailed" class="flex flex-wrap items-center justify-between gap-2" data-order-failure>
                    <p class="text-sm text-error">{{ $t("todo.error.order_load_failed") }}</p>
                    <UButton size="sm" color="neutral" variant="subtle" :loading="orderReading" @click="void readOrder()">{{ $t("common.action.refresh") }}</UButton>
                  </div>

                  <EmptyState v-else-if="orderJobs.length === 0" :text="$t('todo.status.no_instructions')" />

                  <article v-for="one in orderJobs" :key="one.job" class="rounded-md border border-default bg-elevated/40 p-3" data-order-job>
                    <p class="flex flex-wrap items-center gap-x-2 text-sm">
                      <span class="font-medium tabular-nums">#{{ one.job }}</span>
                      <span v-if="one.agent !== ''" class="break-all text-muted">{{ one.agent }}</span>
                      <span class="text-muted tabular-nums">{{ formatStamp(one.startedAt) }}</span>
                    </p>

                    <p v-if="one.prompt !== null" class="mt-1 text-sm break-words whitespace-pre-wrap text-highlighted" data-order-prompt>{{ one.prompt.text }}</p>

                    <template v-if="one.prompt !== null && one.prompt.english !== null && one.prompt.english !== ''">
                      <p class="mt-1 text-sm text-muted">{{ $t("todo.label.order_english") }}</p>
                      <p class="font-mono text-sm break-words whitespace-pre-wrap text-highlighted" data-order-english>{{ one.prompt.english }}</p>
                    </template>

                    <ul v-if="one.stages.length > 0" class="mt-2 flex flex-col gap-1" data-order-stages>
                      <li v-for="stage in one.stages" :key="stage.n" class="flex min-w-0 gap-2">
                        <span class="shrink-0 pt-1 text-sm text-muted tabular-nums">{{ stage.n }}</span>
                        <TranslatedText :text="stage.label" class="min-w-0 flex-1" />
                      </li>
                    </ul>
                  </article>
                </div>
              </template>
            </div>
          </div>

          <div
            v-if="twoColumns || RIGHT_TABS.some((one) => one.value === singleTab)"
            class="flex flex-col lg:border-s lg:border-default"
            :class="twoColumns ? 'min-h-0 flex-1' : shownRight === 'talk' ? 'h-[calc(100cqh-2.5rem)] flex-none' : 'flex-1'"
          >
            <UTabs
              v-if="twoColumns"
              v-model="rightTab"
              @update:model-value="pressedTab"
              :items="RIGHT_TABS"
              :content="false"
              color="neutral"
              variant="link"
              size="sm"
              :class="['h-10 shrink-0 px-2', TAB_ROW_LINE]"
              :ui="TAB_ROW_UI"
              :aria-label="$t('todo.aria.item_control')"
            />

            <!-- The talk scrolls its own messages above the box it is typed into, so its column does not
                 scroll around it; every other part scrolls with the column. -->
            <div class="flex min-h-0 flex-1 flex-col gap-2 px-4 py-3" :class="[shownRight === 'talk' ? 'overflow-hidden' : twoColumns ? 'overflow-y-auto' : '', twoColumns ? 'overscroll-contain' : '']">

              <template v-if="shownRight === 'talk'">
              <!-- Talking about this item with the chat agent, and about whatever hangs off it. The chat agent's own
                   session answers, with its tools, so a draft is shaped here message by message and
                   the parts beside it show what the item now says. The messages are kept with the
                   item, so opening it again brings the whole talk back; nothing about it holds
                   the queue. It takes the tab's whole height, with the box it is typed into
                   under the messages. -->
              <div class="flex min-h-0 flex-1 flex-col gap-4">

                <UButton v-if="talkFailure" class="self-end" size="sm" color="neutral" variant="subtle" @click="loadTalk(openedItem.id)">{{ $t("common.action.refresh") }}</UButton>

                <!-- The messages take whatever height the tab has, however few there are — none yet,
                     still loading or not read — so the box under them stands on the tab's bottom
                     edge the way a room's box does. The messages stand on the smaller gap and the box
                     on the larger, or the place a message is written into reads as one more message. -->
                <div ref="talkList" class="flex min-h-40 flex-1 flex-col gap-2 overflow-y-auto" :class="twoColumns ? 'overscroll-contain' : ''">
                  <ContentSkeleton
                    v-if="talkLoading && talk.length === 0"
                    :rows="2"
                    listClass="flex flex-col gap-2"
                    :label="$t('todo.status.talk_loading')"
                  >
                    <div>
                      <SkeletonLine width="w-16" />
                      <SkeletonText :lines="2" size="sm" lastWidth="w-2/3" />
                    </div>
                  </ContentSkeleton>
                  <EmptyState v-else-if="talk.length === 0 && !talkFailure" :text="$t('todo.status.no_talk')" />

                  <div v-for="message in talk" :key="message.id">
                    <p class="text-sm font-medium" :class="message.speaker === 'owner' ? 'text-primary' : 'text-muted'">
                      {{ message.speaker === "owner" ? $t("common.label.speaker_owner") : $t("common.label.speaker_bmo") }}
                    </p>
                    <MarkdownText :text="message.text" class="text-sm text-highlighted" />
                  </div>
                </div>

                <p v-if="talkAnswering" class="text-sm text-muted">{{ $t("common.status.bmo_answering") }}</p>
                <p v-else-if="talkUnanswered !== null" class="text-sm text-warning">{{ talkUnanswered }}</p>
                <p v-if="talkFailure !== null" class="text-sm text-error">{{ talkFailure }}</p>

                <ChatInput
                  v-model="talkText"
                  split
                  :placeholder="$t('todo.placeholder.say_to_bmo')"
                  :maxlength="TALK_LIMIT"
                  :disabled="talkAnswering"
                  :busy="talking"
                  @submit="ask(openedItem.id)"
                />
              </div>
              </template>

              <template v-else-if="openedItem !== null">
              <!-- Where the dialog is too narrow for the head to carry it, the item's assignment heads the manage tab. -->
              <TodoAssignFields v-if="!twoColumns" v-bind="assignment" shape="pairs" @agent="(chosen: ItemAssignment) => void setAgent(openedItem!.id, chosen)" @worker="(chosen: string) => assignWorker(openedItem!.id, chosen)" />

              <!-- His decision on the row first — approving or throwing out a request, or moving
                   and taking back an approved one — then setting it aside, which is neither. -->
              <!-- A merged row is run by nobody, so nothing acts on it here: it is finished with the item
                   it was merged into. -->
              <p v-if="openedItem.mergedInto !== null" class="text-sm text-muted">
                {{ mergedLine($t, openedItem, formatStamp) }}
              </p>

              <div v-else-if="!openedItem.done" class="flex flex-col gap-2 rounded-lg border border-default p-3">
                <template v-if="setAside(openedItem) || openedItem.place.state === 'awaiting-approval'">
                  <GrowingTextarea
                    v-if="!setAside(openedItem)"
                    v-model="note"
                   
                    :rows="2"
                    size="sm"
                    :maxlength="NOTE_LIMIT"
                    :placeholder="$t('todo.placeholder.approval_note')"
                    :aria-label="$t('todo.label.field_note')"
                  />

                  <div class="flex flex-wrap justify-end gap-2">
                    <UButton
                      v-if="!setAside(openedItem)"
                      size="sm"
                      icon="i-material-symbols-check"
                      :label="$t('todo.action.approve')"
                      :loading="busy.has(busyKey(openedItem.id, 'approve'))"
                      :disabled="busyBlocks(busy, openedItem.id, 'approve')"
                      @click="approve(openedItem.id)"
                    />

                    <template v-if="confirming === openedItem.id">
                      <UButton
                        size="sm"
                        color="error"
                        icon="i-material-symbols-delete-outline"
                        :label="$t('todo.action.confirm_discard')"
                        :loading="busy.has(busyKey(openedItem.id, 'drop'))"
                        :disabled="busyBlocks(busy, openedItem.id, 'drop')"
                        @click="drop(openedItem.id)"
                      />
                      <UButton
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        :label="$t('common.action.cancel')"
                        :disabled="busy.has(busyKey(openedItem.id, 'drop'))"
                        @click="confirming = null"
                      />
                    </template>

                    <UButton
                      v-else
                      size="sm"
                      color="error"
                      variant="ghost"
                      icon="i-material-symbols-delete-outline"
                      :label="$t('todo.action.discard')"
                      :disabled="busyBlocks(busy, openedItem.id, 'drop')"
                      @click="confirming = openedItem.id"
                    />
                  </div>
                </template>

                <template v-else>
                  <div class="flex flex-wrap justify-end gap-2">
                    <UTooltip :text="$t('todo.action.move_top')">
                      <UButton
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        icon="i-material-symbols-keyboard-double-arrow-up"
                        :aria-label="$t('todo.action.move_top')"
                        :disabled="!canTop(board.queue, openedItem.id)"
                        :loading="busy.has(busyKey(openedItem.id, 'top'))"
                        @click="act(openedItem.id, 'top')"
                      />
                    </UTooltip>
                    <UTooltip :text="$t('common.action.move_up')">
                      <UButton
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        icon="i-material-symbols-arrow-upward"
                        :aria-label="$t('common.action.move_up')"
                        :disabled="!canMove(board.queue, openedItem.id, 'up')"
                        :loading="busy.has(busyKey(openedItem.id, 'move', 'up'))"
                        @click="act(openedItem.id, 'move', { direction: 'up' })"
                      />
                    </UTooltip>
                    <UTooltip :text="$t('common.action.move_down')">
                      <UButton
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        icon="i-material-symbols-arrow-downward"
                        :aria-label="$t('common.action.move_down')"
                        :disabled="!canMove(board.queue, openedItem.id, 'down')"
                        :loading="busy.has(busyKey(openedItem.id, 'move', 'down'))"
                        @click="act(openedItem.id, 'move', { direction: 'down' })"
                      />
                    </UTooltip>
                    <UTooltip :text="$t('todo.action.move_bottom')">
                      <UButton
                        size="sm"
                        color="neutral"
                        variant="ghost"
                        icon="i-material-symbols-keyboard-double-arrow-down"
                        :aria-label="$t('todo.action.move_bottom')"
                        :disabled="!canBottom(board.queue, openedItem.id)"
                        :loading="busy.has(busyKey(openedItem.id, 'bottom'))"
                        @click="act(openedItem.id, 'bottom')"
                      />
                    </UTooltip>
                  </div>

                  <!-- An approved item takes his word too, without having to leave the queue. -->
                  <GrowingTextarea
                    v-model="note"
                   
                    :rows="2"
                    size="sm"
                    :maxlength="NOTE_LIMIT"
                    :placeholder="$t('todo.label.field_note')"
                    :aria-label="$t('todo.label.field_note')"
                  />

                  <p v-if="jobGoingOn(openedItem.place.state)" class="text-sm text-warning">
                    {{ $t("todo.status.next_run_applies") }}
                  </p>

                  <div class="flex justify-end">
                    <UButton
                      size="sm"
                      color="neutral"
                      variant="subtle"
                      icon="i-material-symbols-format-quote-outline"
                      :label="$t('common.action.save')"
                      :loading="busy.has(busyKey(openedItem.id, 'approve'))"
                      @click="approve(openedItem.id)"
                    />
                  </div>
                </template>

                <!-- Stopped now: whatever of the item is in flight ends, what it finished stays, and
                     the item is held as his stop until the hold is taken back. The reason is what
                     the item carries meanwhile, so the button waits for one. -->
                <div v-if="canStop(openedItem)" class="-mx-3 flex flex-wrap items-center gap-2 border-t border-default px-3 pt-2" data-item-stop>
                  <UInput
                    v-model="stopWhy"
                    class="min-w-0 flex-1"
                    size="sm"
                    :maxlength="STOP_REASON_LIMIT"
                    :placeholder="$t('todo.label.stop_reason')"
                    :aria-label="$t('todo.label.stop_reason')"
                  />
                  <UButton
                    size="sm"
                    color="warning"
                    variant="subtle"
                    icon="i-material-symbols-back-hand-outline"
                    :label="$t('todo.action.stop')"
                    :disabled="stopWhy.trim() === ''"
                    :loading="busy.has(busyKey(openedItem.id, 'stop'))"
                    @click="stop(openedItem.id)"
                  />
                  <p v-if="stopFailure !== null" role="alert" class="basis-full text-sm whitespace-pre-line text-error">{{ stopFailure }}</p>
                </div>

                <!-- Set aside for now, or taken back. It is neither dropping nor closing: the row
                     keeps its place and its approval, and the queue simply stops seeing it. A request
                     waiting on approval is never set aside, and a hold its own job keeps until its
                     commit goes live is the deployment's to let go, so neither stands on those. A hold
                     carries its reason, so the button waits for one. -->
                <div v-if="canHold(openedItem) || setAside(openedItem)" class="-mx-3 flex flex-wrap items-center gap-2 border-t border-default px-3 pt-2">
                  <template v-if="canHold(openedItem)">
                    <UInput
                      v-model="holdWhy"
                      class="min-w-0 flex-1"
                      size="sm"
                      :maxlength="HOLD_REASON_LIMIT"
                      :placeholder="$t('todo.label.hold_reason')"
                      :aria-label="$t('todo.label.hold_reason')"
                    />
                    <UButton
                      size="sm"
                      color="neutral"
                      variant="subtle"
                      icon="i-material-symbols-pause"
                      :label="$t('todo.action.hold')"
                      :disabled="holdWhy.trim() === ''"
                      :loading="busy.has(busyKey(openedItem.id, 'hold'))"
                      @click="hold(openedItem.id)"
                    />
                    <p v-if="holdFailure !== null" role="alert" class="basis-full text-sm whitespace-pre-line text-error">{{ holdFailure }}</p>
                  </template>

                  <template v-else>
                    <!-- Since when, as which kind — a hold, a stop, a hold on failure — and why. -->
                    <p class="min-w-0 flex-1 text-sm break-words text-muted">{{ heldLine($t, openedItem, formatStamp) }}</p>
                    <UButton
                      size="sm"
                      color="primary"
                      variant="subtle"
                      icon="i-material-symbols-play-arrow"
                      :label="$t('todo.action.unhold')"
                      :loading="busy.has(busyKey(openedItem.id, 'release'))"
                      @click="release(openedItem.id)"
                    />
                  </template>
                </div>

                <!-- The item's job notices, switched off with the reason it carries while they are off, or back on. A
                     finished or merged item sends none, so it stands neither. -->
                <div v-if="canSwitchNotices(openedItem)" class="-mx-3 flex flex-wrap items-center gap-2 border-t border-default px-3 pt-2" data-item-notices>
                  <template v-if="openedItem.noticesOff === null">
                    <UInput
                      v-model="noticesWhy"
                      class="min-w-0 flex-1"
                      size="sm"
                      :maxlength="NOTICES_REASON_LIMIT"
                      :placeholder="$t('todo.label.notices_reason')"
                      :aria-label="$t('todo.label.notices_reason')"
                    />
                    <UButton
                      size="sm"
                      color="neutral"
                      variant="subtle"
                      icon="i-material-symbols-notifications-off-outline"
                      :label="$t('todo.action.notices_off')"
                      :disabled="noticesWhy.trim() === ''"
                      :loading="busy.has(busyKey(openedItem.id, 'notices_off'))"
                      @click="noticesOff(openedItem.id)"
                    />
                  </template>

                  <template v-else>
                    <p class="min-w-0 flex-1 text-sm break-words text-muted">{{ noticesOffLine($t, openedItem, formatStamp) }}</p>
                    <UButton
                      size="sm"
                      color="primary"
                      variant="subtle"
                      icon="i-material-symbols-notifications-outline"
                      :label="$t('todo.action.notices_on')"
                      :loading="busy.has(busyKey(openedItem.id, 'notices_on'))"
                      @click="noticesOn(openedItem.id)"
                    />
                  </template>

                  <p v-if="noticesFailure !== null" role="alert" class="basis-full text-sm whitespace-pre-line text-error">{{ noticesFailure }}</p>
                </div>
              </div>

              <EmptyState v-else :text="$t('todo.status.done_nothing_to_do')" />

              </template>
            </div>
          </div>
        </div>
      </div>
    </template>
  </component>
</template>

<script setup lang="ts">
import { useChoiceLooks } from "~/domain/room-choices";
import {
  APPEND_LIMIT,
  NOTE_LIMIT,
  HOLD_REASON_LIMIT,
  NOTICES_REASON_LIMIT,
  STOP_REASON_LIMIT,
  RAISE_LIMIT,
  RAISE_TITLE_LIMIT,
  RESOLUTION_LIMIT,
  TALK_LIMIT
} from "#shared/config";
import { fromTodoLabel, noteStrands, sourcesOf } from "#shared/raised-from";
import { waitingWords } from "#shared/queue-standing";
import { UDrawer, UModal } from "#components";
import { jobStuck, jobWaits } from "#shared/job-wait";
import { jobGoingOn, jobLogStands } from "#shared/item-place";
import { useAgentCatalogue } from "~/domain/catalogue";
import { useHeldWhileClosing } from "bmo-ui/app/domain/closing";
import { useCloseGuard } from "bmo-ui/app/domain/form-save";
import { failureText } from "bmo-ui/app/domain/errors";
import { useLiveRefresh } from "~/domain/events";
import { useIsland } from "bmo-ui/app/domain/island";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { countText } from "~/domain/numbers";
import { receivedWord } from "~/domain/received-word";
import { questionsOfTodo } from "~/domain/questions";
import { isWritten } from "~/domain/written-body";
import { formatStamp } from "bmo-ui/app/domain/time";
import {
  approvalCells,
  REVIEW_KIND_LABELS,
  reviewCheckLabel,
  busyBlocks,
  busyKey,
  canBottom,
  canHold,
  canSwitchNotices,
  canMove,
  canResolve,
  canStop,
  canTop,
  heldLine,
  noticesOffLine,
  jobRecordLine,
  mergedLine,
  placeWordOf,
  requesterLine,
  setAside,
  stateColour,
  stateIcon,
  stateIconClass,
  stateLabel,
  stopDetail,
  unfinishedLabel,
  waitingMoment
} from "~/domain/todos";
import { usePolling } from "~/domain/polling";
import { planStages } from "~/domain/stepper";
import { itemFiguresLine } from "~/domain/stage-figures";
import { useOpenedReadings } from "~/domain/text-reading";
import type { ItemAssignment } from "~/domain/item-assignment";
import type { ApprovalCell, TodoActFields } from "~/domain/todos";

import type { SelectMenuItem } from "@nuxt/ui";
import type { Ref } from "vue";
import type {
  ItemJob,
  ItemRuns,
  JobLine,
  JobPrompt,
  JobQuestion,
  JobStages,
  RoomSummary,
  StandingNote,
  TodoAction,
  TodoActionResult,
  TodoApproval,
  TodoBoard,
  TodoItem,
  TodoNote,
  TodoReport,
  TodoReview,
  TodoTalk,
  TodoTalkMessage
} from "#shared/types";
import type { QuestionCard } from "~/domain/questions";

interface Props {
  // Whether the panel holding this dialog is the one a person is reading, which is the one panel
  // that draws it.
  shows: boolean;
  // The row the panel has open, looked up out of every list its board holds.
  item: TodoItem | null;
  // What the dialog acts through and stays true to, which is the panel's: which row is open, which
  // buttons are waiting on the bot, the line under the list, the board and the clock, and the one
  // road every change to a row goes by.
  panel: {
    opened: Ref<number | null>;
    busy: Ref<Set<string>>;
    board: Ref<TodoBoard>;
    questions: Ref<JobQuestion[]>;
    now: Ref<number>;
    rooms: Ref<RoomSummary[]>;
    act: (id: number, action: TodoAction, fields?: TodoActFields, failureKey?: string, refused?: (said: string) => void) => Promise<boolean>;
    reload: () => Promise<void>;
    fetchStray: (id: number) => Promise<void>;
  };
}

const props = defineProps<Props>();
const { t } = useI18n();
// Each agent drawn as every picker of agents draws it (`~/domain/room-choices`).
const { agentLook } = useChoiceLooks();
const island = useIsland(t);
const emit = defineEmits<{
  close: [];
  // A question of the item was taken to the owner's room to be talked over, which the panel closes the dialog for.
  chat: [];
  // The job log of the running item, which the panel opens.
  log: [item: TodoItem];
  // The log of one job that carried the item, or of one of its stages, whatever state the item stands in, which
  // the panel opens.
  "job-log": [job: ItemJob, stage?: number];
}>();

const { opened, busy, board, questions, now, rooms, act, reload, fetchStray } = props.panel;

// The repositories an item may go to, out of the one catalogue read every screen shares: the list is the agency's, so
// this dialog holds none of its own and a repository the owner adds stands here without a change.
const { agents } = useAgentCatalogue();

// What the select stands on for a row nobody has assigned. A select cannot carry an empty string
// as a value, so the unassigned state has a name of its own here and is written back as null.
const UNASSIGNED = "-";

const workers = computed(() => agents.value.agents.filter((agent) => agent.kind === "repository"));

const workerOptions = computed(() => [
  { label: t("todo.label.unassigned_builtin"), value: UNASSIGNED },
  ...workers.value.map((agent) => ({ label: agent.label ?? agent.name, value: agent.name, ...agentLook(agent.name, agent.label ?? agent.name) }))
]);

// What the line beside the select says: where the work will actually be done, which is the one
// thing the name alone does not tell him.
function workerNote(item: TodoItem): string {
  return workers.value.find((agent) => agent.name === item.worker)?.path ?? "";
}

// The open item's approval line in its head, the pairs that wait on the approvals standing as bars until they are first
// read.
const approvalLine = computed<ApprovalCell[]>(() => {
  const item = openedItem.value;

  if (item === null) return [];

  return approvalCells(t, item, approvalsLoading.value && approvals.value.length === 0 ? null : approvals.value, requesterLine(item, rooms.value));
});

// What the open item's assignment is drawn from, in the head or at the top of the manage tab alike.
const assignment = computed(() => {
  const item = openedItem.value!;

  return {
    item,
    ranItem: ranItem.value,
    workerOptions: workerOptions.value,
    unassigned: UNASSIGNED,
    workerPath: workerNote(item),
    agentBusy: busy.value.has(busyKey(item.id, "agent")) || busy.value.has(busyKey(item.id, "model")),
    workerBusy: busy.value.has(busyKey(item.id, "worker"))
  };
});


const route = useRoute();
const router = useRouter();

// Whether a sheet or a modal, on the same width every other dialog in this console changes at.
const narrow = useNarrow();

// What the dialog draws is the open row for as long as the dialog can still be seen: dismissing
// it takes half a second to slide away, and a dialog that emptied itself the moment it was
// dismissed would slide away as a blank frame.
const rowItem = useHeldWhileClosing(() => props.item);
// The item as the dialog's own read of it carries its long texts, laid over the live fields of the row.
// The list row leaves those texts out (docs/web.md, the TODO panel's section), so the tabs that read
// them stand on this read while the row still says where the item stands now.
const readItem = ref<{ id: number; item: TodoItem } | null>(null);
const itemReading = ref(false);
const itemFailed = ref(false);
let itemGeneration = 0;
const openedItem = computed<TodoItem | null>(() => {
  const row = rowItem.value;
  const read = readItem.value;

  if (row === null) return null;
  if (read === null || read.id !== row.id) return row;

  return { ...row, instruction: read.item.instruction, goal: read.item.goal, background: read.item.background, conversation: read.item.conversation };
});
const itemTextsReady = computed(() => openedItem.value !== null && readItem.value?.id === openedItem.value.id);
// The titles of the items this one was merged with, each read in the reader's language where the browser reads on
// opening, as the item's own title is, and standing as filed otherwise.
const mergedTitles = useOpenedReadings(() =>
  openedItem.value === null
    ? []
    : [openedItem.value.mergedIntoTitle, ...openedItem.value.mergedFrom.map((one) => one.title)].filter((title): title is string => title !== null)
);

function titleRead(title: string | null): string | null {
  return title === null ? null : (mergedTitles.value.get(title) ?? title);
}

const openedStop = computed(() => (openedItem.value === null ? null : stopDetail(t, openedItem.value)));

// What this item waits for, on its own line under the state (docs/web.md, the TODO modal): the parts the agency read
// off its `waiting-for` label, each in the console's own words, beside the note whoever set it waiting left. The
// items those parts name are read with the item, so a line can give a number its title and where that item stands.
const openedWait = computed(() => {
  const words = openedItem.value === null ? null : waitingWords(t, openedItem.value.place.wait, openedItem.value.waitingOn ?? [], waitingMoment, (state) => placeWordOf(t, state));

  // An agency older than the list, with no reason left beside it, has said nothing the console can put on a line.
  return words === null || (words.lines.length === 0 && words.note === null) ? null : words;
});

// What the jobs that carried the item say of it — how many ran it and for how long, its latest job's line, the road
// that job answered on and the plan it laid out of its own — read as it opens, as a job of it starts, every few
// seconds while it runs, and once more as it ends, so the line stands the ended job's own figures and its end
// (docs/web.md, the TODO modal's state tab).
const itemRuns = ref<ItemRuns | null>(null);
// The plan the item's latest job laid out of its own, and the figures of every run that carried the item.
const plannedStages = computed(() => planStages(t, itemRuns.value?.plan ?? [], openedItem.value?.worker ?? t("todo.label.base_worker")));
const figuresLine = computed(() => itemFiguresLine(t, itemRuns.value?.figures ?? null, now.value));
const runsFailed = ref(false);
const runsReading = ref(false);
const RUNS_READ_MS = 3000;

async function readRuns(): Promise<void> {
  const item = openedItem.value;

  if (item === null) return;

  runsReading.value = true;

  try {
    const read = await $fetch<ItemRuns>(`/api/todos/${item.id}/runs`);

    if (openedItem.value?.id === item.id) {
      itemRuns.value = read;
      runsFailed.value = false;
    }
  } catch {
    // A read that fails leaves the record as it stood; the job record says so only where nothing was read yet.
    if (openedItem.value?.id === item.id) runsFailed.value = true;
  } finally {
    runsReading.value = false;
  }
}

// The jobs the job record lists: undefined while the first read is out, null where nothing could be read.
const itemJobs = computed<ItemJob[] | null | undefined>(() => {
  if (itemRuns.value !== null) return itemRuns.value.jobs;

  return runsFailed.value ? null : undefined;
});

// Where the item and its jobs stand, which the workspace reads itself again on as it moves, so a job reaching its last
// stage brings its merge up while the dialog stands open.
const workspaceStanding = computed(() => [openedItem.value?.place.state ?? "", String(openedItem.value?.place.stage ?? ""), ...(itemRuns.value?.jobs ?? []).map((job) => `${job.job}:${job.state}`)].join(" "));

// Whether a job of the item goes on at all: read off its place, the one answer every screen asks the same question
// with (`#shared/item-place`).
const itemJobGoingOn = computed(() => openedItem.value !== null && jobGoingOn(openedItem.value.place.state));

watch(() => openedItem.value?.id ?? null, (id) => {
  itemRuns.value = null;
  runsFailed.value = false;
  if (id !== null) void readRuns();
}, { immediate: true });
usePolling(() => {
  if (itemJobGoingOn.value) void readRuns();
}, RUNS_READ_MS);
// The panel reads the board again whenever the agency says a job started, changed or ended, so the place the item's
// job stands in is that news here: a job that starts is read at once, and one that ends once more for its own figures.
watch(() => itemJobGoingOn.value, () => void readRuns());

// The item's last job once its runs are read. Before that, an item whose job goes on or that is done had one, so its
// place is kept (undefined); an item that waits may have none, so nothing is kept for it (null).
const lastJob = computed<JobLine | null | undefined>(() => {
  if (itemRuns.value !== null) return itemRuns.value.latest;

  return itemJobGoingOn.value || openedItem.value?.done === true ? undefined : null;
});

const lastJobTimes = computed(() => itemRuns.value?.jobs.find((one) => one.job === lastJob.value?.job) ?? null);

// The item as its record reads it once its runs are read.
const ranItem = computed<TodoItem | null>(() => {
  const item = openedItem.value;
  const runs = itemRuns.value;

  return item === null || runs === null ? null : { ...item, attempts: Math.max(1, runs.attempts), seconds: runs.seconds, ranOn: runs.ranOn ?? item.ranOn };
});

// The dialog standing, as the thing that opens it and the thing that closes it. Closing goes
// through the panel's own toggle, the one the row's press uses, so what the address carries and
// what is typed into the boxes are let go of in exactly one place however the dialog was
// dismissed — the close button, the backdrop, the escape key or the back gesture.
const detailOpen = computed({
  get: () => opened.value !== null,
  set: (standing: boolean) => {
    if (!standing && opened.value !== null) {
      emit("close");
    }
  }
});

// The raising form holds what he typed until it is sent, so every way out of the dialog asks first while it holds
// anything; one opened and left blank, or emptied again, closes at once (docs/web.md, 「Forms」).
const raiseHolds = (): boolean =>
  raising.value.size > 0 &&
  (raiseTitle.value.trim() !== "" || raiseGoal.value.trim() !== "" || raiseBackground.value.trim() !== "" || raiseSources.value.length > 0 || raiseStrands.value.length > 0);
const closeGuard = useCloseGuard(detailOpen, raiseHolds, t);

// A sheet still closing reads a tap on the drawer under it as a press outside it, and asks to close as that tap ends,
// in the very event whose tap has just opened a row again. A close asked in the event that opened the dialog is that
// late word, so the row stays open; every close asked later goes through the guard.
let openingEvent = false;

function askedClose(): void {
  if (!openingEvent) void closeGuard.leave();
}

const detailShell = computed(() => {
  const shared = { title: openedItem.value === null ? "TODO" : `#${openedItem.value.id} ${openedItem.value.title}`, description: t("todo.label.detail_description") };

  return narrow.value
    ? { ...shared, direction: "bottom" as const, handleOnly: true, ui: { content: "h-[92dvh]" } }
    : { ...shared, ui: { content: "max-w-3xl h-[80dvh] lg:max-w-[min(96vw,88rem)] lg:h-[90dvh]" } };
});

// What is typed into the open item's approval comment box.
const note = ref("");

// The open item's reports as this dialog last read them, by the item they were read for. The list row carries
// no report bodies, so until the dialog's own read lands the tabs that show them stand empty.
const readReports = ref<{ id: number; reports: TodoReport[] } | null>(null);
const shownReports = computed<TodoReport[]>(() => {
  const item = openedItem.value;

  if (item === null) return [];

  return readReports.value?.id === item.id ? readReports.value.reports : [];
});
// Why the item was held belongs to what became of it, not to how it ended.
const resultReports = computed(() => shownReports.value.filter((report) => report.kind !== "held"));
const holdReports = computed(() => shownReports.value.filter((report) => report.kind === "held").sort((a, b) => b.at - a.at || b.id - a.id));

// The detail's tabs stand in the order the work goes through, its last step first (docs/web.md, the TODO modal's
// section): how the item ended, what became of it, what the work was told and the request's own words on the left,
// the talk about it and what he does to it on the right. The order is the procedure read backwards, so it never
// moves as records arrive; where the dialog is too narrow for two columns the same tabs are one row, in the same
// order.
// The result tab is there only on an item that carries a report other than a hold reason, or an outstanding note.
const RESULT_TAB = { value: "result", label: t("todo.label.result"), icon: "i-material-symbols-task-alt" };
// The progress tab always stands, its label carrying how many times the work was sent back.
const progressTab = computed(() => {
  const sent = openedItem.value?.rejections ?? 0;
  const label = sent > 0 ? `${t("todo.label.progress")} · ${t("todo.label.rejections", { n: sent })}` : t("todo.label.progress");

  return { value: "progress", label, icon: "i-material-symbols-fact-check-outline" };
});
// What the work was told: the item's brief, and under it the words each of its jobs was started on.
const ORDER_TAB = { value: "order", label: t("todo.label.field_instruction"), icon: "i-material-symbols-assignment-outline" };
// The request's own words: the conversation it was asked in, its background and its goal, with its plan under them.
const REQUEST_TAB = { value: "conversation", label: t("todo.label.request_text"), icon: "i-material-symbols-forum-outline" };
// The open item's review as this dialog last read it, by the item it was read for.
const readReviews = ref<{ id: number; reviews: TodoReview[] } | null>(null);
const reviews = computed<TodoReview[]>(() => (readReviews.value !== null && readReviews.value.id === openedItem.value?.id ? readReviews.value.reviews : []));
// The tab reads them newest first.
const newestReviews = computed(() => [...reviews.value].reverse());
const RIGHT_TABS = [
  { value: "talk", label: t("todo.label.discussion"), icon: "i-material-symbols-chat-outline" },
  { value: "control", label: t("todo.label.control"), icon: "i-material-symbols-settings-outline" }
];
const hasResult = computed(() => openedItem.value !== null && (resultReports.value.length > 0 || openedItem.value.unfinished !== null));

const leftTabs = computed(() => [
  ...(hasResult.value ? [RESULT_TAB] : []),
  progressTab.value,
  ORDER_TAB,
  REQUEST_TAB
]);
// The one row of a narrow dialog carries the names alone: six tabs with their icons are wider than
// a phone, and a row that scrolls sideways hides the last of them. It stands in the same order as the two columns'.
const detailTabs = computed(() => [...leftTabs.value, ...RIGHT_TABS].map(({ value, label }) => ({ value, label })));

const twoColumns = useNarrow("(min-width: 1024px)");
const leftTab = ref("progress");
const rightTab = ref("talk");
const singleTab = ref("progress");
// Every item opens on the row's first tab — its result where it carries one, its progress otherwise — and the talk
// on the right. The one way in that asks for another place is the item's question chip, which stands the progress
// tab where its card is.
// The reads the item opens with land after it is drawn, so until the reports have landed the opening place is the
// progress; once they have, or once the reader presses a tab, the place is his.
// The place is not chosen again as the item changes, so an item that ends while it is being read keeps the tab he is
// on; one whose result goes away while he stands on it falls back to the row's first place
// rather than to a tab that is no longer there.
// The open item whose tabs were chosen, so a re-read that hands it back after a moment of none keeps the tab being
// read. The reader closing it lets it go, so the same item opened again opens on its first tab.
let tabsChosenFor: number | null = null;
// Whether the item's question chip asked for its card, which then stands its state tab and is brought into view once it
// is drawn, however the item came to be opened.
let seekingQuestion = false;
// Whether a tab of the open item was chosen by hand, a press on a row or a way in that asks for a place; the place
// then stands where it was put and the reads the item opens with leave it.
let tabsPressed = false;

// The rows' first places as the tabs stand now, the left column's and the narrow row's, which is where an item opens
// and where a tab that goes away under the reader falls back to.
function firstLeftTab(): string {
  return leftTabs.value[0]?.value ?? "progress";
}
function firstSingleTab(): string {
  return detailTabs.value[0]?.value ?? "progress";
}

function pressedTab(): void {
  tabsPressed = true;
}

// The opening place, stood again on the first tabs as the rows now stand, unless a tab was chosen by hand.
function standFirstTabs(): void {
  if (tabsPressed || seekingQuestion) return;

  leftTab.value = firstLeftTab();
  singleTab.value = firstSingleTab();
}

watch(
  () => props.item?.id ?? null,
  (id) => {
    if (id !== null && id !== tabsChosenFor) {
      tabsChosenFor = id;
      tabsPressed = seekingQuestion;
      rightTab.value = "talk";
      if (seekingQuestion) {
        leftTab.value = "progress";
        singleTab.value = "progress";
      } else {
        standFirstTabs();
      }
    }
  },
  { immediate: true }
);
watch(
  () => hasResult.value,
  (has) => {
    if (!has) {
      leftTab.value = leftTab.value === "result" ? firstLeftTab() : leftTab.value;
      singleTab.value = singleTab.value === "result" ? firstSingleTab() : singleTab.value;
    }
  }
);
const shownLeft = computed(() => (twoColumns.value ? leftTab.value : singleTab.value));
const shownRight = computed(() => (twoColumns.value ? rightTab.value : singleTab.value));

// One of the item's jobs as the instruction tab reads it: the words it was started on, as the job service reads
// them, and the sentence its plan wrote for each stage that left one.
interface OrderJob {
  job: number;
  agent: string;
  startedAt: number;
  prompt: JobPrompt | null;
  stages: { n: number; label: string }[];
}

// What each of the item's jobs was told, read off the job service and the agency the first time the tab is opened
// for the item (docs/web.md, the TODO modal's section): the newest job first, as the job record lists them. A read
// that cannot be made says so with the press that asks for it again, and is never shown as no instruction.
const orderRead = ref<{ id: number; jobs: OrderJob[] } | null>(null);
const orderReading = ref(false);
const orderFailed = ref(false);
let orderGeneration = 0;

// The jobs whose words say something: a job started on no prompt, or whose plan wrote no sentence, stands nowhere.
const orderJobs = computed<OrderJob[]>(() =>
  (orderRead.value?.jobs ?? []).filter((one) => (one.prompt !== null && one.prompt.text.trim() !== "") || one.stages.length > 0)
);

async function readOrder(): Promise<void> {
  const item = openedItem.value;

  if (item === null) return;

  const id = item.id;
  const mine = ++orderGeneration;
  const latest = (): boolean => mine === orderGeneration && openedItem.value?.id === id;

  orderReading.value = true;
  orderFailed.value = false;

  try {
    let jobs = itemJobs.value;

    if (jobs === null || jobs === undefined) {
      await readRuns();
      jobs = itemJobs.value;
    }

    if (!latest()) return;

    // Nothing to list is not the same as nothing read: where the runs stand no list at all, the words are unread.
    if (jobs === null || !Array.isArray(jobs)) {
      orderFailed.value = true;

      return;
    }

    const read = await Promise.all(
      jobs.map(async (one): Promise<OrderJob | null> => {
        try {
          const [prompted, staged] = await Promise.all([
            $fetch<{ prompt: JobPrompt | null }>(`/api/agents/${encodeURIComponent(one.agent)}/job-prompt`, { query: { job: one.job } }),
            $fetch<JobStages>(`/api/jobs/${one.job}/stages`)
          ]);

          return {
            job: one.job,
            agent: one.agent,
            startedAt: one.startedAt,
            prompt: prompted.prompt,
            stages: staged.stages.flatMap((stage) => (stage.label === null || stage.label.trim() === "" ? [] : [{ n: stage.n, label: stage.label.trim() }]))
          };
        } catch {
          return null;
        }
      })
    );

    if (!latest()) return;

    orderFailed.value = read.some((one) => one === null);
    orderRead.value = { id, jobs: read.filter((one): one is OrderJob => one !== null) };
  } finally {
    if (latest()) orderReading.value = false;
  }
}

// The tab reads once, the first time it is opened for the item; the refresh press beside a failed read is the only
// other ask. Another item opened takes the reading back to none.
watch(shownLeft, (tab) => {
  if (tab === "order" && openedItem.value !== null && orderRead.value?.id !== openedItem.value.id && !orderReading.value) void readOrder();
});
watch(
  () => openedItem.value?.id ?? null,
  () => {
    orderGeneration++;
    orderRead.value = null;
    orderReading.value = false;
    orderFailed.value = false;
  }
);

// The open item's questions waiting on the owner's answer, out of the console's one reading of them: what its chip
// reads, and whether its card stands.
const waitingQuestions = computed(() =>
  openedItem.value === null ? [] : questions.value.filter((question) => question.todoId === openedItem.value!.id && question.settledAt === null)
);
// Where the card stands, once it is drawn.
const questionPlace = ref<HTMLElement | null>(null);

// The card the item's question is answered on, brought into view: its tab stood, and the card scrolled to once it is
// drawn, now where it already is, or as soon as the tab or the dialog draws it. The focus stays where the dialog puts it
// as it opens.
function showQuestion(): void {
  seekingQuestion = true;
  tabsPressed = true;
  leftTab.value = "progress";
  singleTab.value = "progress";
  void nextTick(() => reveal(questionPlace.value));
}

function reveal(place: HTMLElement | null): void {
  if (place === null || !seekingQuestion) return;

  seekingQuestion = false;
  place.scrollIntoView({ block: "start" });
}

watch(questionPlace, (place) => reveal(place));

// Which item is a step away from being thrown out: nothing here is removed on one press.
const confirming = ref<number | null>(null);
// Which rows have the raise box open, and what is typed into it. One box is open at a time in
// practice, but the set is what keeps it open on the row it belongs to rather than on whichever
// row happens to be open.
const raising = ref(new Set<number>());
const raiseTitle = ref("");
// What the row is to reach, and what stands around the work — the two texts a raise writes, of the three an item
// says of itself. The third, the words it was asked in, the server reads off the notes the row takes up.
const raiseGoal = ref("");
const raiseBackground = ref("");
// The other notes he named as sources of the row he is raising, each as the from-todo label names it: a note's item
// and one numbered strand of it, or the item alone for a note with none. The row he is standing on is always one and
// is never in here: it is not his to unpick.
const raiseSources = ref<string[]>([]);
// The notes still standing that he may name beside it, read as the form opens; null while that reading is under way.
const openNotes = ref<StandingNote[] | null>(null);
// The numbered strands of the note he stands on that the row takes up; none picked takes the note up whole.
const raiseStrands = ref<number[]>([]);
// The raising form's title box, which the head's create button puts the typing in.
const raiseTitleBox = useTemplateRef<{ inputRef: HTMLInputElement | null }>("raiseTitleBox");
// The head row's buttons are the library's small ones, and the create button standing among them takes that size.
const ROW_BUTTONS = { button: { size: "sm" } } as const;
// What is typed into the box beside the hold button: why it is set aside, which the hold waits for.
const holdWhy = ref("");
// What is typed into the box beside the switch-off of the item's job notices, which waits for it the same way.
const noticesWhy = ref("");
// Why the last stop, hold or switch of the notices sent from here was refused, said in its own row until the next send.
const stopFailure = ref<string | null>(null);
const holdFailure = ref<string | null>(null);
const noticesFailure = ref<string | null>(null);
// What is typed into the box beside the stop button. A stop takes a reason, so the button waits.
const stopWhy = ref("");
// What is typed into the open item's box for resolving the outstanding note: the one line that
// says what makes the note no longer outstanding. It belongs to the row that is open, so it goes when another one is.
const why = ref("");
// The talk the open item carries, whether it is being read, what is typed into its box, whether his
// words are on their way to the bot, whether the chat agent is answering, why the last message came back with
// nothing, and what came back when the talk could not be read or sent. It belongs to whichever item
// is open and is read again every time one is.
const talk = ref<TodoTalkMessage[]>([]);
const talkLoading = ref(false);
const talkText = ref("");
const talking = ref(false);
const talkAnswering = ref(false);
const talkUnanswered = ref<string | null>(null);
const talkFailure = ref<string | null>(null);
// What has been added to the open item since it was filed, whether it is being read, what is typed
// into the box that adds one, and what came back when an adding failed. Like the talk, it belongs
// to whichever item is open and is read again every time one is.
const notes = ref<TodoNote[]>([]);
const notesLoading = ref(false);
const noteText = ref("");
const noteFailure = ref<string | null>(null);
// Which lot of words is standing armed to be taken back. One at a time: arming another is what
// disarms the one before it, so there is never more than one press on the screen that cannot be
// taken back.
const confirmingNote = ref<number | null>(null);
// The words people added, apart from the chat agent's changes to the brief, which stand under the brief.
// The list holds the standing words and the ones taken back, in the order they were said, because
// a word withdrawn is part of what happened to the item; the two are counted apart because only
// the first of them still asks the chat agent for anything.
const addedNotes = computed(() => notes.value.filter((note) => note.kind !== "change"));
const standingNotes = computed(() => addedNotes.value.filter((note) => note.removedAt === null));
const removedNotes = computed(() => addedNotes.value.filter((note) => note.removedAt !== null));
// The chat agent's changes to the brief, oldest first, as the brief came to be.
const briefChanges = computed(() => notes.value.filter((note) => note.kind === "change" && note.removedAt === null));

// Where a change the chat agent made stands with the job it was made for: handed and when, still waiting
// to be handed, or made while no job ran, for the next one to read in the brief.
function changeHanded(change: TodoNote): string {
  if (change.deliveredAt !== null) {
    return t("todo.status.change_handed", { time: formatStamp(change.deliveredAt) });
  }

  return change.jobId !== null ? t("todo.status.change_waiting") : t("todo.status.change_no_job");
}
// Every time the open item's approval was given or taken back, newest first, with whose hand it
// was and the road it came by. The chat agent and a job approve by roads of their own, so the record is read
// with the item, after his own press and again whenever the queue moves.
const approvals = ref<TodoApproval[]>([]);
const approvalsLoading = ref(false);
const approvalsFailure = ref<string | null>(null);
// Which read of the open item is the latest. A read that finished after the dialog moved on to
// another row, or after a later read of the same list began, has nothing left to write; the
// dialog going away counts as moving on.
let detailGeneration = 0;
let talkGeneration = 0;
let notesGeneration = 0;
let reportsGeneration = 0;
let approvalsGeneration = 0;
let settledGeneration = 0;
onScopeDispose(() => { detailGeneration++; });
// Where the talk's messages scroll. A message that has just arrived is the one he is waiting for, so the
// list goes to its foot whenever the talk grows rather than leaving the answer below the box.
const talkList = useTemplateRef<HTMLElement>("talkList");
watch(
  () => talk.value.length,
  () => void nextTick(() => {
    if (talkList.value !== null) {
      talkList.value.scrollTop = talkList.value.scrollHeight;
    }
  })
);

// The questions this item's job put to the owner that are settled, as the dialog last read them: the ones still open
// are the card above them, from the console's one reading of the open questions.
const settledQuestions = ref<JobQuestion[]>([]);
const settledLoading = ref(false);
const settledFailure = ref<string | null>(null);

function settledQuestionsOf(todoId: number): QuestionCard[] {
  return questionsOfTodo(t, settledQuestions.value, todoId, now.value);
}

// The open item's settled questions, read as it opens and again when bmo-job says one of its questions or replies
// moved, so a question its time settled on the recommendation lands here as the card above lets it go. A read that
// fails leaves what stands and says so beneath them.
async function loadSettled(id: number): Promise<void> {
  const generation = detailGeneration;
  const mine = ++settledGeneration;
  const latest = (): boolean => generation === detailGeneration && mine === settledGeneration && opened.value === id;

  settledLoading.value = true;

  try {
    const answer = await $fetch<JobQuestion[]>(`/api/todos/${id}/questions`);

    if (latest()) {
      settledQuestions.value = answer;
      settledFailure.value = null;
    }
  } catch (error) {
    if (latest()) settledFailure.value = failureText(error, t("todo.error.questions_load_failed"));
  } finally {
    if (latest()) settledLoading.value = false;
  }
}

// How a question reads at a glance: still waiting, his own answer, or the recommendation its time ran out on.
function questionTone(card: QuestionCard): string {
  if (card.state === "open") {
    return "border-warning/40 bg-warning/5 text-warning";
  }

  return card.state === "owner" ? "border-primary/30 bg-primary/5 text-primary" : "border-default text-muted";
}

// The panel has just opened a row or let go of one. Opening brings up whatever word is already on
// it, so saving does not wipe it by accident, and closing leaves nothing behind.
function toggled(id: number, closed: boolean, word: string): void {
  detailGeneration++;

  if (closed) {
    tabsChosenFor = null;
    seekingQuestion = false;
    clearRaise();
  } else {
    openingEvent = true;
    setTimeout(() => (openingEvent = false));
  }

  confirming.value = null;
  note.value = closed ? "" : word;
  why.value = "";
  stopWhy.value = "";
  holdWhy.value = "";
  noticesWhy.value = "";
  stopFailure.value = null;
  holdFailure.value = null;
  noticesFailure.value = null;

  talk.value = [];
  talkText.value = "";
  talkAnswering.value = false;
  talkUnanswered.value = null;
  talkFailure.value = null;

  notes.value = [];
  noteText.value = "";
  readItem.value = null;
  itemReading.value = false;
  itemFailed.value = false;
  readReports.value = null;
  readReviews.value = null;
  noteFailure.value = null;
  confirmingNote.value = null;

  approvals.value = [];
  approvalsFailure.value = null;

  settledQuestions.value = [];
  settledFailure.value = null;

  if (!closed) {
    void readOpened(id);
  }
}

// The panel has opened the row the address names. What is typed into the other boxes stands; the
// row's own word is brought up and the item is read as a press on its row reads it.
async function asked(id: number, word: string): Promise<void> {
  note.value = word;
  await readOpened(id);
}

// Everything the dialog reads of an item it has just opened, however it came to be opened: the item's own long
// texts, its talk, its added words, its reports, its review, its approval and its settled questions. Once they have
// landed the tabs carry their moments, and the item opens on the row's first tab as it now stands.
async function readOpened(id: number): Promise<void> {
  const generation = detailGeneration;

  await Promise.all([loadItem(id), loadTalk(id), loadNotes(id), loadReports(id), loadReviews(id), loadApprovals(id), loadSettled(id)]);
  if (generation === detailGeneration && opened.value === id && tabsChosenFor === id) standFirstTabs();
}

// The item whole, its long texts and its reports' bodies among them: the list row leaves them out, so the dialog
// reads the item each time it opens and lays its texts over the row's live fields. A read that fails leaves the
// row standing and says so in the tabs that read those texts, with the press that asks for it again.
async function loadItem(id: number): Promise<void> {
  const generation = detailGeneration;
  const mine = ++itemGeneration;
  const latest = (): boolean => generation === detailGeneration && mine === itemGeneration;

  itemReading.value = true;
  itemFailed.value = false;

  try {
    const answer = await $fetch<TodoItem>(`/api/todos/${id}`);

    if (latest() && opened.value === id) {
      readItem.value = { id, item: answer };
      itemFailed.value = false;
    }
  } catch {
    if (latest() && opened.value === id) itemFailed.value = true;
  } finally {
    if (latest()) itemReading.value = false;
  }
}

// The talk is read when the item is opened, and only then: it is about that one item, and there
// is nothing of it to show until he opens it.
async function loadTalk(id: number): Promise<void> {
  const generation = detailGeneration;
  const mine = ++talkGeneration;
  const latest = (): boolean => generation === detailGeneration && mine === talkGeneration;
  talkLoading.value = true;
  talkFailure.value = null;
  try {
    const answer = await $fetch<TodoTalk>(`/api/todos/${id}/talk`);
    if (latest() && opened.value === id) {
      // A talk that answers no messages, as a unit answering in another shape does, stands as none.
      talk.value = Array.isArray(answer.messages) ? answer.messages : [];
      talkAnswering.value = answer.answering;
      talkUnanswered.value = answer.failure;
    }
  } catch (error) {
    if (latest() && opened.value === id) talkFailure.value = failureText(error, t("todo.error.talk_load_failed"));
  } finally {
    if (latest()) talkLoading.value = false;
  }
}

// One message. bmo-job writes the words down at once and the chat agent's own session answers when its place in
// line comes, so what is sent is read straight back and the answer arrives later, as the news that
// the talk moved. Nothing is named or launched any later for it: a message is a round of the chat agent's
// session, not a job.
async function ask(id: number): Promise<void> {
  const said = talkText.value.trim();

  if (said === "") {
    return;
  }

  talking.value = true;
  talkFailure.value = null;

  try {
    await $fetch(`/api/todos/${id}/talk`, { method: "POST", body: { text: said } });
    talkText.value = "";
    await loadTalk(id);
  } catch (error) {
    // Words the bot refused were not written down, so what he typed stays in the box to send again.
    talkFailure.value = failureText(error, t("common.error.send_failed"));
  } finally {
    talking.value = false;
  }
}

// What has been added to the item is read when it is opened, again after one is added, and again
// whenever the bot says the queue moved: the row that comes back carries when it landed and
// whether the running job has been handed it, and neither of those is this dialog's to guess at.
// The read the bot's word sets off is quiet — it draws over what stands rather than blanking the
// list to a placeholder first, since most of the time nothing on it changed.
async function loadNotes(id: number, quiet = false): Promise<void> {
  const generation = detailGeneration;
  const mine = ++notesGeneration;
  const latest = (): boolean => generation === detailGeneration && mine === notesGeneration;
  if (!quiet) {
    notesLoading.value = true;
    noteFailure.value = null;
  }
  try {
    const answer = await $fetch<TodoNote[]>(`/api/todos/${id}/notes`);
    if (latest() && opened.value === id) {
      notes.value = answer;
      noteFailure.value = null;
    }
  } catch (error) {
    if (latest() && opened.value === id) noteFailure.value = failureText(error, t("todo.error.notes_load_failed"));
  } finally {
    if (latest()) notesLoading.value = false;
  }
}

// The item's reports are read when it is opened and again whenever the bot says the queue moved, so a report written
// while the dialog stands lands in it. A read moves nobody: the result tab takes its place in the row behind the
// item's own words wherever the reports come in, and the reader stays on the tab they reached.
async function loadReports(id: number): Promise<void> {
  const generation = detailGeneration;
  const mine = ++reportsGeneration;
  const latest = (): boolean => generation === detailGeneration && mine === reportsGeneration;

  try {
    const answer = await $fetch<TodoReport[]>(`/api/todos/${id}/reports`);

    if (latest() && opened.value === id) readReports.value = { id, reports: answer };
  } catch {
    // A read that fails leaves no reports drawn, since the list row carries none of their words.
  }
}

// The record of the open item's approval, read the way its added words are: a quiet read draws over
// what stands, since the queue moving is seldom news of an approval.
async function loadApprovals(id: number, quiet = false): Promise<void> {
  const generation = detailGeneration;
  const mine = ++approvalsGeneration;
  const latest = (): boolean => generation === detailGeneration && mine === approvalsGeneration;
  if (!quiet) {
    approvalsLoading.value = true;
    approvalsFailure.value = null;
  }
  try {
    const answer = await $fetch<TodoApproval[]>(`/api/todos/${id}/approvals`);
    if (latest() && opened.value === id) {
      approvals.value = answer;
      approvalsFailure.value = null;
    }
  } catch (error) {
    if (latest() && opened.value === id) approvalsFailure.value = failureText(error, t("todo.error.approvals_load_failed"));
  } finally {
    if (latest()) approvalsLoading.value = false;
  }
}

// The panel heard that the queue moved, which can be news of the open row's added words.
function reread(id: number): void {
  void loadNotes(id, true);
  void loadReports(id);
  void loadReviews(id);
  void loadApprovals(id, true);
  void loadSettled(id);
}

// The item's review is read when it is opened and again whenever the bot says the queue moved, so an entry written
// while the dialog stands lands in it. A read that fails leaves what stands.
let reviewsGeneration = 0;
async function loadReviews(id: number): Promise<void> {
  const generation = detailGeneration;
  const mine = ++reviewsGeneration;

  try {
    const answer = await $fetch<TodoReview[]>(`/api/todos/${id}/reviews`);

    if (generation === detailGeneration && mine === reviewsGeneration && opened.value === id) {
      readReviews.value = { id, reviews: answer };
    }
  } catch {
    // The review stands as last read where this read could not be made.
  }
}

// One lot of words onto an item that already stands. The bot writes them — which job they landed
// in the middle of is the bot's own reading of the queue — so what is added is read back rather
// than put on the screen from here.
async function append(id: number): Promise<void> {
  const said = noteText.value.trim();

  if (said === "") {
    return;
  }

  const key = busyKey(id, "append");

  busy.value.add(key);
  noteFailure.value = null;

  try {
    await $fetch("/api/todos", { method: "POST", body: { action: "append", id, text: said } });
    noteText.value = "";
    await loadNotes(id);
    // The row itself says nothing new, but a job that is running now has one more thing to do
    // before it may report, and the queue is what says whether one is.
    await reload();
  } catch (error) {
    // Nothing was written, so what he typed stays in the box to send again.
    noteFailure.value = failureText(error, t("todo.error.note_send_failed"));
  } finally {
    busy.value.delete(key);
  }
}

// Taking one lot of those words back. The bot writes it, and the row is marked rather than
// deleted, so what comes back is the item's own record read again rather than a row struck off
// the screen from here.
async function unappend(id: number, noteId: number): Promise<void> {
  const key = busyKey(id, "unappend");

  busy.value.add(key);
  noteFailure.value = null;

  try {
    await $fetch("/api/todos", { method: "POST", body: { action: "unappend", id, noteId } });
    confirmingNote.value = null;
    await loadNotes(id);
  } catch (error) {
    // Nothing was written, so the words stand where they were and the confirmation stands with
    // them: the press he made is the one to make again.
    noteFailure.value = failureText(error, t("todo.error.note_delete_failed"));
  } finally {
    busy.value.delete(key);
  }
}

// The open item's talk is read again when the bot says it moved: his words written down, or
// The chat agent's answer on it over, answered or not. The talk of any other item is not this dialog's news.
useLiveRefresh(
  () => {
    if (opened.value !== null) {
      void loadTalk(opened.value);
    }
  },
  {
    on: ["todo-talk"],
    where: (event) => event.type === "todo-talk" && event.todoId === opened.value
  }
);

// A merge link goes to the item it names, in the same dialog: the address is written over rather
// than stepped, since the dialog is the one thing standing and Back closes it.
async function openLinked(id: number): Promise<void> {
  await fetchStray(id);
  await router.replace({ query: { ...route.query, todo: id } });
}

// A wait's line names an item or names nothing of the kind: pressed where it names one, which opens that item in
// this same dialog, the address written over as every link from the dialog has it written.
async function openWaited(id: number | null): Promise<void> {
  if (id !== null) await openLinked(id);
}

// Which worker is to do it. Nothing else about the row moves: an assignment says where the work
// will be done, not what the work is, so its place in the queue and everything on it stand. The chosen
// value in its cell is what says it went through (docs/web.md, 「Messages」).
async function assignWorker(id: number, chosen: string): Promise<void> {
  const worker = chosen === UNASSIGNED ? null : chosen;

  await act(id, "worker", { worker }, "todo.error.worker_change_failed");
}

// Whom its jobs go out on, one agent or a model and a role, written to its labels. Nothing else about the row moves,
// and a job already running keeps its agent.
async function setAgent(id: number, assignment: ItemAssignment): Promise<void> {
  if ("agent" in assignment) await act(id, "agent", { agent: assignment.agent }, "todo.error.agent_change_failed");
  else await act(id, "model", { model: assignment.model, role: assignment.role ?? undefined }, "todo.error.agent_change_failed");
}

async function approve(id: number): Promise<void> {
  await act(id, "approve", { note: note.value.trim() });
  void loadApprovals(id, true);
}

// An outstanding note that is no longer outstanding — every part of it either done since, or standing as a
// TODO row of its own. What the job wrote stays on the row word for word; what is added is the
// line saying why it no longer stands. The bot refuses a note that is not there and one already
// resolved, and the refusal comes back in the message pill.
async function resolve(id: number): Promise<void> {
  const said = why.value.trim();

  if (said === "") {
    return;
  }

  if (await act(id, "resolve", { why: said })) why.value = "";
}

// Setting one aside, with the reason it is kept with; the button waits for one.
async function hold(id: number): Promise<void> {
  const reason = holdWhy.value.trim();

  if (reason === "") return;

  holdFailure.value = null;

  if (await act(id, "hold", { why: reason }, undefined, (said) => (holdFailure.value = said))) holdWhy.value = "";
}

// Switching its job notices off, with the reason it carries while they are off; the button waits for one.
async function noticesOff(id: number): Promise<void> {
  const reason = noticesWhy.value.trim();

  if (reason === "") return;

  noticesFailure.value = null;

  if (await act(id, "notices_off", { why: reason }, undefined, (said) => (noticesFailure.value = said))) noticesWhy.value = "";
}

// Switching them back on.
async function noticesOn(id: number): Promise<void> {
  noticesFailure.value = null;
  await act(id, "notices_on", {}, undefined, (said) => (noticesFailure.value = said));
}

// Stopping it now. The bot ends what is in flight and holds the item with the reason; the runs end
// after the answer, and the row reads as stopping until they have.
async function stop(id: number): Promise<void> {
  const reason = stopWhy.value.trim();

  if (reason === "") {
    return;
  }

  stopFailure.value = null;

  if (await act(id, "stop", { why: reason }, undefined, (said) => (stopFailure.value = said))) stopWhy.value = "";
}

// Taking it back. It returns to exactly the place it had: its priority never moved.
async function release(id: number): Promise<void> {
  await act(id, "release");
}

function openRaise(id: number): void {
  clearRaise();
  raising.value = new Set([id]);
  void readOpenNotes();
}

// The notes still standing, read afresh each time the form opens: no line of the board carries its note (docs/web.md,
// the TODO panel's section). Only the latest reading lands, and one that fails leaves the chooser empty and says so.
let openNotesReading = 0;

async function readOpenNotes(): Promise<void> {
  const reading = ++openNotesReading;

  openNotes.value = null;

  try {
    const read = await $fetch<StandingNote[]>("/api/todos/standing-notes");

    if (reading === openNotesReading) openNotes.value = read;
  } catch (error) {
    if (reading !== openNotesReading) return;

    openNotes.value = [];
    island.fail(error, t("todo.error.standing_notes_failed"));
  }
}

// The raising form closed and emptied, as a dialog closed with it lets go of what was typed.
function clearRaise(): void {
  raising.value = new Set();
  raiseTitle.value = "";
  raiseGoal.value = "";
  raiseBackground.value = "";
  raiseSources.value = [];
  raiseStrands.value = [];
}

// The head's create button: the result comes forward wherever the reader stood, with the raising form
// open under the note and its title box holding the typing. A form already open keeps what is typed in it.
function startRaise(id: number): void {
  tabsPressed = true;
  leftTab.value = "result";
  singleTab.value = "result";
  if (!raising.value.has(id)) {
    openRaise(id);
  }
  void nextTick(() => raiseTitleBox.value?.inputRef?.focus());
}

// The numbered strands of the open note, each by its number and its first words, for the row to take up.
const strandChoices = computed(() => noteStrands(openedItem.value?.unfinished ?? "").map((strand) => ({ label: `${strand.number}. ${strand.text}`, value: strand.number })));

// The notes he may name beside the one he is standing on. Every item whose outstanding note is
// still standing is here, whichever page of the board it is on and whatever is being searched for
// — the row he is looking at and the note that points at the same work are two different rows,
// and he has not searched for the second one. A note that numbers its strands stands as a group
// headed by its item, each strand a choice naming its item so the chosen ones read apart; one that
// numbers none is one choice taking it up whole.
function otherNotes(id: number): SelectMenuItem[][] {
  return (openNotes.value ?? [])
    .filter((note) => note.id !== id)
    .map((note) => {
      const named = `#${note.id} ${note.title}`;

      if (note.strands.length === 0) return [{ label: named, value: fromTodoLabel([{ item: note.id, strand: null }]) }];

      return [
        { type: "label" as const, label: named },
        ...note.strands.map((strand) => ({ label: `#${note.id} ${strand.number}. ${strand.text}`, value: fromTodoLabel([{ item: note.id, strand: strand.number }]) }))
      ];
    });
}

function closeRaise(id: number): void {
  const held = new Set(raising.value);

  held.delete(id);
  raising.value = held;
}

// A strand of this note, raised as a row of its own. It goes up unapproved and waits with the
// other requests: raising is not approving, and what is worth doing is still his to say.
async function raise(id: number): Promise<void> {
  const title = raiseTitle.value.trim();
  const goal = raiseGoal.value.trim();
  const background = raiseBackground.value.trim();

  if (title === "" || goal === "") {
    return;
  }

  const key = busyKey(id, "raise");

  busy.value.add(key);

  try {
    const sources = sourcesOf(raiseSources.value.join(","));
    const strands = [...raiseStrands.value];
    const answer = await $fetch<TodoActionResult>("/api/todos", {
      method: "POST",
      body: { action: "raise", id, title, goal, background, sources, strands }
    });
    const from = [...new Set([id, ...sources.map((source) => source.item)])].map((one) => `#${one}`).join(", ");

    closeRaise(id);
    // The new line is news the reader has not seen yet, standing among the requests: the pill names it and its press
    // opens it (docs/web.md, the TODO panel's section).
    island.say(
      answer.raised === undefined
        ? { tone: "success", title: t("todo.message.raised", { from }) }
        : {
            tone: "success",
            title: t("todo.message.raised_item", { from, id: answer.raised }),
            to: router.resolve({ query: { ...route.query, todo: answer.raised } }).fullPath
          }
    );
    await reload();
  } catch (error) {
    island.fail(error, t("todo.error.create_failed"));
  } finally {
    busy.value.delete(key);
  }
}

// The confirmation stands until the press it started comes back: its discard button is the one
// wearing the spinner, and taking it off the screen mid-press would leave the wait nothing to
// show itself on.
async function drop(id: number): Promise<void> {
  const dropped = await act(id, "drop");

  confirming.value = null;

  if (dropped) opened.value = null;
}

defineExpose({ toggled, asked, reread, showQuestion });
</script>
