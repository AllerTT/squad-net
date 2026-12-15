import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MessageFeed } from '../../src/components/chats/MessageFeed';
import { GaussBadge } from '../../src/components/common/GaussBadge';
import { renderAiRichText } from '../../src/lib/aiMarkup';
import { chatService } from '../../src/services/chatService';
import type { MessageWithMeta } from '../../src/types/domain';

describe('Gauss AI & Channel Controls', () => {
  it('renders GaussBadge with bold highlighted Гаусс text', () => {
    render(<GaussBadge subtitle="СОВЕТНИК" size="md" />);
    const nameEl = screen.getByText('Гаусс');
    expect(nameEl).toBeInTheDocument();
    expect(nameEl.className).toContain('font-black');
    expect(screen.getByText('СОВЕТНИК')).toBeInTheDocument();
  });

  it('parses rich AI markup tags (rainbow, fire, strikethrough, bold)', () => {
    render(
      <div>
        {renderAiRichText(
          'Старт [rainbow]РАДУГА[/rainbow] и [fire]ОГОНЬ[/fire] [s]отмена[/s] [b]ВАЖНО[/b]',
        )}
      </div>,
    );

    const rainbow = screen.getByText('РАДУГА');
    expect(rainbow.className).toContain('shop-nick-rainbow');

    const fire = screen.getByText('ОГОНЬ');
    expect(fire.className).toContain('text-[#FB923C]');

    const strike = screen.getByText('отмена');
    expect(strike.className).toContain('line-through');

    const bold = screen.getByText('ВАЖНО');
    expect(bold.className).toContain('font-black');
  });

  it('renders ai_event message as a prominent Gauss event card with missions', () => {
    const aiMsg: MessageWithMeta = {
      id: 'msg-ai-1',
      room_id: 'room-1',
      sender_id: 'user-1',
      content: '[СОБЫТИЕ ГАУССА] Ночь боссов',
      message_type: 'system',
      metadata: {
        kind: 'ai_event',
        title: '[rainbow]НОЧЬ БОССОВ[/rainbow]',
        description: 'Убейте [fire]трёх боссов[/fire] без [s]читов[/s] паники!',
        effect: 'fire',
        missions: [{ title: 'Без смертей', reward_pts: 75 }],
      },
      attachment_url: null,
      reply_to_id: null,
      expires_at: null,
      edited_at: null,
      created_at: new Date().toISOString(),
      reactions: [],
    };

    render(
      <MessageFeed
        messages={[aiMsg]}
        currentUserId="user-1"
        stickers={[]}
        activeAttack={null}
        onReply={() => {}}
        onEditMessage={async () => {}}
        onDeleteMessage={async () => {}}
        onToggleReaction={async () => {}}
        onRespondGameInvite={async () => {}}
      />,
    );

    expect(screen.getByText('Гаусс')).toBeInTheDocument();
    expect(screen.getByText('СОБЫТИЕ')).toBeInTheDocument();
    expect(screen.getByText('НОЧЬ БОССОВ')).toBeInTheDocument();
    expect(screen.getByText('трёх боссов')).toBeInTheDocument();
    expect(screen.getByText('читов')).toHaveClass('line-through');
    expect(screen.getByText('+75 PTS')).toBeInTheDocument();
    expect(screen.getByText('Без смертей')).toBeInTheDocument();
  });

  it('exposes kickRoomMember and leaveRoom on chatService', () => {
    expect(typeof chatService.kickRoomMember).toBe('function');
    expect(typeof chatService.leaveRoom).toBe('function');
  });
});
